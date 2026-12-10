"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { describe, test } = require("node:test");

const repositoryRoot = path.resolve(__dirname, "../../..");
const serviceStartupTimeoutMs = 10000;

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

function processOutput(output) {
  return `stdout:\n${output.stdout}\nstderr:\n${output.stderr}`;
}

async function waitForHealth(child, healthUrl, output, serviceName) {
  const deadline = Date.now() + serviceStartupTimeoutMs;
  let lastError = "No response received";

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`${serviceName} exited before becoming ready.\n${processOutput(output)}`);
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

  throw new Error(`${serviceName} did not become ready: ${lastError}\n${processOutput(output)}`);
}

async function startService(t, script, environment, healthUrl, serviceName) {
  const output = { stdout: "", stderr: "" };
  const child = spawn(process.execPath, [path.join(repositoryRoot, script)], {
    cwd: repositoryRoot,
    env: { ...process.env, ...environment },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", chunk => { output.stdout += chunk.toString(); });
  child.stderr.on("data", chunk => { output.stderr += chunk.toString(); });
  t.after(() => stopService(child));
  await waitForHealth(child, healthUrl, output, serviceName);
  return child;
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

async function startBookingAndInventory(t) {
  const inventoryPort = await findAvailablePort();
  const bookingPort = await findAvailablePort();
  const inventoryUrl = `http://127.0.0.1:${inventoryPort}`;
  const bookingUrl = `http://127.0.0.1:${bookingPort}`;

  await startService(
    t,
    "src/inventory.js",
    { INVENTORY_PORT: String(inventoryPort) },
    `${inventoryUrl}/health`,
    "Inventory API"
  );
  await startService(
    t,
    "src/booking.js",
    { BOOKING_PORT: String(bookingPort), INVENTORY_URL: inventoryUrl },
    `${bookingUrl}/health`,
    "Booking API"
  );

  return { bookingUrl, inventoryUrl };
}

async function startBookingOnly(t, inventoryUrl) {
  const bookingPort = await findAvailablePort();
  const bookingUrl = `http://127.0.0.1:${bookingPort}`;
  await startService(
    t,
    "src/booking.js",
    { BOOKING_PORT: String(bookingPort), INVENTORY_URL: inventoryUrl },
    `${bookingUrl}/health`,
    "Booking API"
  );
  return bookingUrl;
}

async function postBooking(bookingUrl, payload) {
  return fetch(`${bookingUrl}/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
}

async function readBookings(bookingUrl) {
  const response = await fetch(`${bookingUrl}/bookings`);
  assert.equal(response.status, 200);
  return response.json();
}

function assertErrorBody(body, code) {
  assert.deepEqual(Object.keys(body), ["error"]);
  assert.deepEqual(Object.keys(body.error).sort(), ["code", "message"]);
  assert.equal(body.error.code, code);
  assert.equal(typeof body.error.message, "string");
  assert.ok(body.error.message.length > 0);
}

describe("Booking API ↔ Inventory API integration", { concurrency: 1 }, () => {
  test("[INT-01] booking success reserves inventory and records one confirmed booking", { timeout: 20000 }, async t => {
    const { bookingUrl, inventoryUrl } = await startBookingAndInventory(t);
    const response = await postBooking(bookingUrl, {
      customerName: "QA Guest 01",
      roomId: "R101",
      nights: 2
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.deepEqual(Object.keys(body), ["data"]);
    assert.deepEqual(
      Object.keys(body.data).sort(),
      ["createdAt", "customerName", "id", "nights", "roomId", "status"].sort()
    );
    assert.match(body.data.id, /^B\d{4}$/);
    assert.equal(body.data.customerName, "QA Guest 01");
    assert.equal(body.data.roomId, "R101");
    assert.equal(body.data.nights, 2);
    assert.equal(body.data.status, "CONFIRMED");
    assert.ok(Number.isFinite(Date.parse(body.data.createdAt)));

    const availabilityResponse = await fetch(`${inventoryUrl}/rooms/R101/availability`);
    const availability = await availabilityResponse.json();
    assert.equal(availabilityResponse.status, 200);
    assert.equal(availability.roomId, "R101");
    assert.equal(availability.available, false);

    const bookings = await readBookings(bookingUrl);
    assert.equal(bookings.data.length, 1);
    assert.equal(bookings.data[0].id, body.data.id);
    assert.equal(bookings.data[0].status, "CONFIRMED");
  });

  test("[INT-02] unavailable room is rejected without creating a booking", { timeout: 20000 }, async t => {
    const { bookingUrl, inventoryUrl } = await startBookingAndInventory(t);
    const response = await postBooking(bookingUrl, {
      customerName: "QA Guest 02",
      roomId: "R103",
      nights: 1
    });
    const body = await response.json();

    assert.equal(response.status, 409);
    assertErrorBody(body, "ROOM_UNAVAILABLE");
    assert.deepEqual((await readBookings(bookingUrl)).data, []);

    const availabilityResponse = await fetch(`${inventoryUrl}/rooms/R103/availability`);
    const availability = await availabilityResponse.json();
    assert.equal(availabilityResponse.status, 200);
    assert.equal(availability.available, false);
  });

  test("[INT-03] unknown room returns the provider 404 and creates no booking", { timeout: 20000 }, async t => {
    const { bookingUrl } = await startBookingAndInventory(t);
    const response = await postBooking(bookingUrl, {
      customerName: "QA Guest 03",
      roomId: "R404",
      nights: 3
    });
    const body = await response.json();

    assert.equal(response.status, 404);
    assertErrorBody(body, "ROOM_NOT_FOUND");
    assert.deepEqual((await readBookings(bookingUrl)).data, []);
  });

  test("[INT-04] invalid booking is rejected before contacting Inventory", { timeout: 20000 }, async t => {
    let dependencyCalls = 0;
    const inventoryProbe = createServer((_request, response) => {
      dependencyCalls += 1;
      response.writeHead(500, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { code: "UNEXPECTED_CALL", message: "Probe received a request" } }));
    });
    const inventoryPort = await listen(inventoryProbe);
    t.after(() => closeServer(inventoryProbe));
    const bookingUrl = await startBookingOnly(t, `http://127.0.0.1:${inventoryPort}`);

    const response = await postBooking(bookingUrl, {
      customerName: "QA Guest 04",
      roomId: "R101",
      nights: 0
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assertErrorBody(body, "VALIDATION_ERROR");
    assert.equal(dependencyCalls, 0);
    assert.deepEqual((await readBookings(bookingUrl)).data, []);
  });

  test("[INT-05] Inventory connection failure returns 503 and creates no booking", { timeout: 20000 }, async t => {
    let dependencyCalls = 0;
    const failingInventory = createServer(request => {
      dependencyCalls += 1;
      request.socket.destroy();
    });
    const inventoryPort = await listen(failingInventory);
    t.after(() => closeServer(failingInventory));
    const bookingUrl = await startBookingOnly(t, `http://127.0.0.1:${inventoryPort}`);

    const response = await postBooking(bookingUrl, {
      customerName: "QA Guest 05",
      roomId: "R101",
      nights: 2
    });
    const body = await response.json();

    assert.equal(response.status, 503);
    assertErrorBody(body, "INVENTORY_SERVICE_UNAVAILABLE");
    assert.equal(dependencyCalls, 1);
    assert.deepEqual((await readBookings(bookingUrl)).data, []);
  });
});
