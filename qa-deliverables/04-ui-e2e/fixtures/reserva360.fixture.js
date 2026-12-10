"use strict";

const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const { test: base } = require("@playwright/test");

const repositoryRoot = path.resolve(__dirname, "../../..");
const startupTimeoutMs = 10000;

async function findAvailablePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
  return port;
}

function stopService(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();

  return new Promise(resolve => {
    const timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      resolve();
    }, 3000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

async function startService(script, environment, healthUrl, serviceName, services) {
  const output = { stdout: "", stderr: "" };
  const child = spawn(process.execPath, [path.join(repositoryRoot, script)], {
    cwd: repositoryRoot,
    env: { ...process.env, ...environment },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", chunk => { output.stdout += chunk.toString(); });
  child.stderr.on("data", chunk => { output.stderr += chunk.toString(); });
  services.push(child);

  const deadline = Date.now() + startupTimeoutMs;
  let lastError = "No response received";
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`${serviceName} exited before readiness.\n${output.stdout}\n${output.stderr}`);
    }

    try {
      const response = await fetch(healthUrl);
      if (response.ok) return;
      lastError = `Health check returned HTTP ${response.status}`;
    } catch (error) {
      lastError = error.message;
    }

    await new Promise(resolve => setTimeout(resolve, 50));
  }

  throw new Error(`${serviceName} did not become ready: ${lastError}\n${output.stdout}\n${output.stderr}`);
}

const test = base.extend({
  app: async ({}, use) => {
    const services = [];
    try {
      const inventoryPort = await findAvailablePort();
      const bookingPort = await findAvailablePort();
      const gatewayPort = await findAvailablePort();
      const inventoryUrl = `http://127.0.0.1:${inventoryPort}`;
      const bookingUrl = `http://127.0.0.1:${bookingPort}`;
      const gatewayUrl = `http://127.0.0.1:${gatewayPort}`;

      await startService(
        "src/inventory.js",
        { INVENTORY_PORT: String(inventoryPort) },
        `${inventoryUrl}/health`,
        "Inventory API",
        services
      );
      await startService(
        "src/booking.js",
        { BOOKING_PORT: String(bookingPort), INVENTORY_URL: inventoryUrl },
        `${bookingUrl}/health`,
        "Booking API",
        services
      );
      await startService(
        "src/gateway.js",
        { PORT: String(gatewayPort), INVENTORY_URL: inventoryUrl, BOOKING_URL: bookingUrl },
        `${gatewayUrl}/api/health`,
        "Gateway",
        services
      );

      await use({ baseUrl: gatewayUrl });
    } finally {
      for (const child of services.reverse()) await stopService(child);
    }
  }
});

module.exports = { test };
