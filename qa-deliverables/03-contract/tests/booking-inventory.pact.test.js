"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { PactV3, MatchersV3, SpecificationVersion, Verifier } = require("@pact-foundation/pact");
const { describe, test } = require("node:test");

const repositoryRoot = path.resolve(__dirname, "../../..");
const pactDirectory = path.resolve(__dirname, "../pacts");
const breakingPactDirectory = path.resolve(__dirname, "../pacts-negative");
const pactFile = path.join(pactDirectory, "Booking API-Inventory API.json");
const breakingPactFile = path.join(breakingPactDirectory, "Booking API Breaking Example-Inventory API.json");
const startupTimeoutMs = 10000;
const pactSpecification = SpecificationVersion.SPECIFICATION_VERSION_V3;
const jsonHeaders = { "Content-Type": "application/json; charset=utf-8" };

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

function closeServer(server) {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
}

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
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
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

function startProcess(script, environment, onExit) {
  const output = { stdout: "", stderr: "" };
  const child = spawn(process.execPath, [path.join(repositoryRoot, script)], {
    cwd: repositoryRoot,
    env: { ...process.env, ...environment },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", chunk => { output.stdout += chunk.toString(); });
  child.stderr.on("data", chunk => { output.stderr += chunk.toString(); });
  if (onExit) onExit(child);
  return { child, output };
}

async function waitForHealth(child, healthUrl, output, serviceName) {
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

async function startBooking(t, inventoryUrl) {
  const port = await findAvailablePort();
  let child;
  const processInfo = startProcess("src/booking.js", {
    BOOKING_PORT: String(port),
    INVENTORY_URL: inventoryUrl
  }, value => { child = value; });
  t.after(() => stopService(child));

  const baseUrl = `http://127.0.0.1:${port}`;
  await waitForHealth(child, `${baseUrl}/health`, processInfo.output, "Booking API");
  return baseUrl;
}

async function startInventoryProcess(port) {
  const processInfo = startProcess("src/inventory.js", { INVENTORY_PORT: String(port) });
  try {
    await waitForHealth(
      processInfo.child,
      `http://127.0.0.1:${port}/health`,
      processInfo.output,
      "Inventory API"
    );
  } catch (error) {
    await stopService(processInfo.child);
    throw error;
  }
  return processInfo.child;
}

async function createInventoryManager(t) {
  const port = await findAvailablePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  let child;

  async function start() {
    child = await startInventoryProcess(port);
  }

  async function stop() {
    await stopService(child);
    child = undefined;
  }

  async function restart() {
    await stop();
    await start();
  }

  t.after(stop);
  await start();
  return { baseUrl, restart };
}

function addAvailabilityInteraction(pact, roomId, available, providerState) {
  pact.addInteraction({
    states: [{ description: providerState }],
    uponReceiving: `a request for availability of ${roomId}`,
    withRequest: {
      method: "GET",
      path: `/rooms/${roomId}/availability`
    },
    willRespondWith: {
      status: 200,
      headers: jsonHeaders,
      body: {
        roomId,
        available: MatchersV3.boolean(available),
        checkedAt: MatchersV3.string("2026-01-01T00:00:00.000Z")
      }
    }
  });
}

function addErrorInteraction(pact, method, roomId, status, code, message, providerState) {
  pact.addInteraction({
    states: [{ description: providerState }],
    uponReceiving: `${method} for ${roomId} returns ${code}`,
    withRequest: {
      method,
      path: method === "GET"
        ? `/rooms/${roomId}/availability`
        : `/rooms/${roomId}/reserve`
    },
    willRespondWith: {
      status,
      headers: jsonHeaders,
      body: {
        error: {
          code,
          message: MatchersV3.string(message)
        }
      }
    }
  });
}

async function sendBooking(bookingUrl, roomId, customerName) {
  return fetch(`${bookingUrl}/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ customerName, roomId, nights: 2 })
  });
}

async function assertBookingError(response, status, code) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.equal(body.error.code, code);
  assert.equal(typeof body.error.message, "string");
}

function clearGeneratedPact(filePath, directory) {
  fs.mkdirSync(directory, { recursive: true });
  fs.rmSync(filePath, { force: true });
}

function providerStateHandlers(inventory) {
  return {
    "R101 is available": () => inventory.restart(),
    "R101 reservation is accepted": () => inventory.restart(),
    "R404 does not exist": () => inventory.restart(),
    "R103 is unavailable": () => inventory.restart(),
    "R102 is available": () => inventory.restart(),
    "R102 is already reserved": async () => {
      await inventory.restart();
      const response = await fetch(`${inventory.baseUrl}/rooms/R102/reserve`, { method: "POST" });
      assert.equal(response.status, 200, "provider state setup must reserve R102");
    },
    "R101 is available for compatibility check": () => inventory.restart()
  };
}

async function verifyPact(t, pactPath) {
  const inventory = await createInventoryManager(t);
  const verifier = new Verifier({
    provider: "Inventory API",
    providerBaseUrl: inventory.baseUrl,
    pactUrls: [pactPath],
    providerVersion: "local",
    publishVerificationResult: false,
    stateHandlers: providerStateHandlers(inventory),
    logLevel: "error",
    timeout: 30000
  });
  return verifier.verifyProvider();
}

describe("Booking API ↔ Inventory API Pact contracts", { concurrency: 1 }, () => {
  test("[PACT-01] Booking consumer generates its real outgoing interactions", { timeout: 60000 }, async t => {
    clearGeneratedPact(pactFile, pactDirectory);
    const pact = new PactV3({
      consumer: "Booking API",
      provider: "Inventory API",
      dir: pactDirectory,
      spec: pactSpecification,
      logLevel: "error"
    });

    addAvailabilityInteraction(pact, "R101", true, "R101 is available");
    pact.addInteraction({
      states: [{ description: "R101 reservation is accepted" }],
      uponReceiving: "a request to reserve R101",
      withRequest: { method: "POST", path: "/rooms/R101/reserve" },
      willRespondWith: {
        status: 200,
        headers: jsonHeaders,
        body: {
          roomId: "R101",
          reserved: MatchersV3.boolean(true),
          status: "HELD"
        }
      }
    });
    addErrorInteraction(
      pact,
      "GET",
      "R404",
      404,
      "ROOM_NOT_FOUND",
      "Habitación no encontrada",
      "R404 does not exist"
    );
    addAvailabilityInteraction(pact, "R103", false, "R103 is unavailable");
    addAvailabilityInteraction(pact, "R102", true, "R102 is available");
    addErrorInteraction(
      pact,
      "POST",
      "R102",
      409,
      "ROOM_UNAVAILABLE",
      "La habitación no está disponible",
      "R102 is already reserved"
    );

    await pact.executeTest(async mockServer => {
      const bookingUrl = await startBooking(t, mockServer.url);

      const success = await sendBooking(bookingUrl, "R101", "QA Pact Guest 01");
      assert.equal(success.status, 201);
      assert.equal((await success.json()).data.status, "CONFIRMED");

      await assertBookingError(
        await sendBooking(bookingUrl, "R404", "QA Pact Guest 02"),
        404,
        "ROOM_NOT_FOUND"
      );
      await assertBookingError(
        await sendBooking(bookingUrl, "R103", "QA Pact Guest 03"),
        409,
        "ROOM_UNAVAILABLE"
      );
      await assertBookingError(
        await sendBooking(bookingUrl, "R102", "QA Pact Guest 04"),
        409,
        "ROOM_UNAVAILABLE"
      );
    });

    assert.ok(fs.existsSync(pactFile), "Pact consumer contract file should be generated");
  });

  test("[PACT-02] Inventory provider verifies all Booking consumer interactions", { timeout: 60000 }, async t => {
    assert.ok(fs.existsSync(pactFile), "Run PACT-01 first to generate the consumer pact");
    await verifyPact(t, pactFile);
  });

  test("[PACT-03] provider verification rejects an incompatible availability type", { timeout: 60000 }, async t => {
    clearGeneratedPact(breakingPactFile, breakingPactDirectory);
    const breakingPact = new PactV3({
      consumer: "Booking API Breaking Example",
      provider: "Inventory API",
      dir: breakingPactDirectory,
      spec: pactSpecification,
      logLevel: "error"
    });
    breakingPact.addInteraction({
      states: [{ description: "R101 is available for compatibility check" }],
      uponReceiving: "an incompatible string availability flag",
      withRequest: {
        method: "GET",
        path: "/rooms/R101/availability"
      },
      willRespondWith: {
        status: 200,
        headers: jsonHeaders,
        body: {
          roomId: "R101",
          available: MatchersV3.string("true"),
          checkedAt: MatchersV3.string("2026-01-01T00:00:00.000Z")
        }
      }
    });

    await breakingPact.executeTest(async mockServer => {
      const response = await fetch(`${mockServer.url}/rooms/R101/availability`);
      assert.equal(response.status, 200);
      assert.equal(typeof (await response.json()).available, "string");
    });

    let verificationError;
    try {
      await verifyPact(t, breakingPactFile);
    } catch (error) {
      verificationError = error;
    }

    assert.ok(verificationError, "The provider verifier must reject the string/boolean mismatch");
    assert.match(verificationError.message, /fail|mismatch|error/i);
  });
});
