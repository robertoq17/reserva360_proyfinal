"use strict";

const { expect } = require("@playwright/test");
const { test } = require("../fixtures/reserva360.fixture");

test("muestra el estado del sistema y las tres habitaciones", async ({ page, app }) => {
  await page.goto(app.baseUrl);

  await expect(page.getByRole("heading", { name: "Habitaciones disponibles" })).toBeVisible();
  await expect(page.getByText("Servicios operativos")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "Suite Andina" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Habitación Ejecutiva" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Habitación Familiar" })).toBeVisible();
});

test("no ofrece para selección una habitación que ya está no disponible", async ({ page, app }) => {
  await page.goto(app.baseUrl);

  const unavailableRoom = page.getByRole("article").filter({ hasText: "R103" });
  await expect(unavailableRoom).toContainText("No disponible");

  const selectableRoomIds = await page.getByLabel("Habitación")
    .locator("option")
    .evaluateAll(options => options.map(option => option.value).filter(Boolean));
  expect(selectableRoomIds).toEqual(["R101", "R102"]);
});

test("confirma una reserva y actualiza la disponibilidad y el listado", async ({ page, app }) => {
  await page.goto(app.baseUrl);
  await page.getByLabel("Nombre del huésped").fill("QA UI Guest");
  await page.getByLabel("Habitación").selectOption("R101");
  await page.getByLabel("Noches").fill("3");

  const bookingResponse = page.waitForResponse(response =>
    response.url().endsWith("/api/bookings/bookings") &&
    response.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  expect((await bookingResponse).status()).toBe(201);

  await expect(page.getByRole("status")).toContainText("Reserva B0001 confirmada correctamente.");
  await expect(page.getByText("QA UI Guest")).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "R101" })).toContainText("No disponible");
  await expect(page.getByLabel("Habitación").locator('option[value="R101"]')).toHaveCount(0);
});

test("bloquea el envío cuando faltan huésped y habitación", async ({ page, app }) => {
  await page.goto(app.baseUrl);
  const submittedBookings = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().endsWith("/api/bookings/bookings")) {
      submittedBookings.push(request);
    }
  });

  const guestName = page.getByLabel("Nombre del huésped");
  const room = page.getByLabel("Habitación");
  await page.getByRole("button", { name: "Confirmar reserva" }).click();

  expect(await guestName.evaluate(input => input.validity.valid)).toBe(false);
  await expect(guestName).toBeFocused();
  expect(await room.evaluate(input => input.validity.valid)).toBe(false);
  expect(await guestName.evaluate(input => input.validationMessage)).not.toBe("");
  expect(submittedBookings).toHaveLength(0);
});

test("bloquea una cantidad de noches fuera del rango permitido", async ({ page, app }) => {
  await page.goto(app.baseUrl);
  await page.getByLabel("Nombre del huésped").fill("QA UI Guest");
  await page.getByLabel("Habitación").selectOption("R101");
  const nights = page.getByLabel("Noches");
  await nights.fill("31");

  const submittedBookings = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().endsWith("/api/bookings/bookings")) {
      submittedBookings.push(request);
    }
  });
  await page.getByRole("button", { name: "Confirmar reserva" }).click();

  expect(await nights.evaluate(input => input.validity.valid)).toBe(false);
  await expect(nights).toBeFocused();
  expect(await nights.evaluate(input => input.validationMessage)).not.toBe("");
  expect(submittedBookings).toHaveLength(0);
});
