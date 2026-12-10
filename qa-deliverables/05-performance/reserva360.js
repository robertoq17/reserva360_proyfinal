import http from "k6/http";
import { check, sleep } from "k6";
import { Rate, Trend } from "k6/metrics";

const requestedBaseUrl = __ENV.BASE_URL || "http://127.0.0.1:3000";
const target = requestedBaseUrl.match(/^https?:\/\/(?:[^@/]+@)?(\[[0-9a-f:.]+\]|[^/:?#]+)(?::\d+)?(?:[/?#]|$)/i);
if (!target) {
  throw new Error("BASE_URL must be an absolute HTTP or HTTPS URL.");
}
const hostname = target[1].replace(/^\[|\]$/g, "").toLowerCase();
const localHosts = ["localhost", "127.0.0.1", "::1", "[::1]"];
if (!localHosts.includes(hostname) && __ENV.ALLOW_AUTHORIZED_TEST_TARGET !== "true") {
  throw new Error("Non-local BASE_URL requires ALLOW_AUTHORIZED_TEST_TARGET=true and an approved test environment.");
}
const BASE_URL = requestedBaseUrl.replace(/\/$/, "");
const profileName = __ENV.TEST_PROFILE || "smoke";

const roomListDuration = new Trend("room_list_duration", true);
const availabilityDuration = new Trend("availability_duration", true);
const bookingFlowDuration = new Trend("booking_flow_duration", true);
const businessChecks = new Rate("business_checks");
const bookingFlowSuccess = new Rate("booking_flow_success");

const readThresholds = {
  http_req_failed: ["rate<0.01"],
  checks: ["rate>0.99"],
  business_checks: ["rate>0.99"],
  room_list_duration: ["p(90)<600", "p(95)<800"],
  availability_duration: ["p(90)<600", "p(95)<800"]
};

const workloads = {
  smoke: {
    scenarios: {
      smoke: {
        executor: "constant-vus",
        exec: "smokeWorkload",
        vus: 1,
        duration: "1m",
        gracefulStop: "10s"
      }
    },
    thresholds: {
      ...readThresholds,
      booking_flow_success: ["rate>0.99"],
      booking_flow_duration: ["p(90)<1000", "p(95)<1500"]
    }
  },
  "ci-smoke": {
    scenarios: {
      smoke: {
        executor: "constant-vus",
        exec: "smokeWorkload",
        vus: 1,
        duration: "15s",
        gracefulStop: "5s"
      }
    },
    thresholds: {
      ...readThresholds,
      booking_flow_success: ["rate>0.99"],
      booking_flow_duration: ["p(90)<1000", "p(95)<1500"]
    }
  },
  load: {
    scenarios: {
      read_workload: {
        executor: "ramping-vus",
        exec: "browseRooms",
        startVUs: 1,
        stages: [
          { target: 5, duration: "1m" },
          { target: 20, duration: "1m" },
          { target: 20, duration: "5m" },
          { target: 0, duration: "1m" }
        ],
        gracefulRampDown: "30s"
      }
    },
    thresholds: readThresholds
  },
  stress: {
    scenarios: {
      read_workload: {
        executor: "ramping-vus",
        exec: "browseRooms",
        startVUs: 1,
        stages: [
          { target: 20, duration: "1m" },
          { target: 40, duration: "2m" },
          { target: 60, duration: "3m" },
          { target: 60, duration: "2m" },
          { target: 0, duration: "1m" }
        ],
        gracefulRampDown: "30s"
      }
    },
    thresholds: readThresholds
  },
  spike: {
    scenarios: {
      read_workload: {
        executor: "ramping-vus",
        exec: "browseRooms",
        startVUs: 1,
        stages: [
          { target: 1, duration: "10s" },
          { target: 40, duration: "10s" },
          { target: 40, duration: "3m" },
          { target: 1, duration: "10s" },
          { target: 0, duration: "10s" }
        ],
        gracefulRampDown: "30s"
      }
    },
    thresholds: readThresholds
  }
};

if (!Object.prototype.hasOwnProperty.call(workloads, profileName)) {
  throw new Error(`Unknown TEST_PROFILE "${profileName}". Choose smoke, ci-smoke, load, stress, or spike.`);
}

export const options = {
  scenarios: workloads[profileName].scenarios,
  thresholds: workloads[profileName].thresholds,
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)"]
};

function recordBusinessCheck(response, assertions, transaction) {
  const passed = check(response, assertions, { transaction });
  businessChecks.add(passed, { transaction });
  return passed;
}

export function browseRooms() {
  const roomsResponse = http.get(`${BASE_URL}/api/inventory/rooms`, {
    tags: { transaction: "room_list" }
  });
  const roomsBody = roomsResponse.status === 200 ? roomsResponse.json() : null;
  const roomIds = roomsBody && Array.isArray(roomsBody.data)
    ? roomsBody.data.map(room => room.id).sort().join(",")
    : "";
  recordBusinessCheck(roomsResponse, {
    "GET room list returns 200": response => response.status === 200,
    "room list contains the three seeded rooms": () => roomIds === "R101,R102,R103"
  }, "room_list");
  roomListDuration.add(roomsResponse.timings.duration, { transaction: "room_list" });

  const availabilityResponse = http.get(`${BASE_URL}/api/inventory/rooms/R103/availability`, {
    tags: { transaction: "room_availability" }
  });
  const availabilityBody = availabilityResponse.status === 200 ? availabilityResponse.json() : null;
  recordBusinessCheck(availabilityResponse, {
    "R103 availability returns 200": response => response.status === 200,
    "R103 remains unavailable": () => Boolean(
      availabilityBody &&
      availabilityBody.roomId === "R103" &&
      availabilityBody.available === false &&
      typeof availabilityBody.checkedAt === "string"
    )
  }, "room_availability");
  availabilityDuration.add(availabilityResponse.timings.duration, { transaction: "room_availability" });

  sleep(1);
}

export function smokeWorkload() {
  if (__ITER === 0) reserveAvailableRooms();
  browseRooms();
}

export function reserveAvailableRooms() {
  const roomIds = ["R101", "R102"];
  for (let index = 0; index < roomIds.length; index += 1) {
    const roomId = roomIds[index];
    const customerName = `K6 Smoke Guest ${index + 1}`;
    const startedAt = Date.now();

    const bookingResponse = http.post(
      `${BASE_URL}/api/bookings/bookings`,
      JSON.stringify({ customerName, roomId, nights: 1 }),
      {
        headers: { "content-type": "application/json" },
        tags: { transaction: "booking_submit" }
      }
    );
    const bookingBody = bookingResponse.status === 201 ? bookingResponse.json() : null;
    const bookingOk = recordBusinessCheck(bookingResponse, {
      "booking request returns 201": response => response.status === 201,
      "booking response confirms the expected guest and room": () => Boolean(
        bookingBody &&
        bookingBody.data &&
        bookingBody.data.status === "CONFIRMED" &&
        bookingBody.data.roomId === roomId &&
        bookingBody.data.customerName === customerName
      )
    }, "booking_submit");

    const availabilityResponse = http.get(
      `${BASE_URL}/api/inventory/rooms/${roomId}/availability`,
      { tags: { transaction: "booking_verify_availability" } }
    );
    const availabilityBody = availabilityResponse.status === 200 ? availabilityResponse.json() : null;
    const availabilityOk = recordBusinessCheck(availabilityResponse, {
      "reserved room availability returns 200": response => response.status === 200,
      "reserved room is no longer available": () => Boolean(
        availabilityBody &&
        availabilityBody.roomId === roomId &&
        availabilityBody.available === false
      )
    }, "booking_verify_availability");

    const bookingsResponse = http.get(`${BASE_URL}/api/bookings/bookings`, {
      tags: { transaction: "booking_verify_listing" }
    });
    const bookingsBody = bookingsResponse.status === 200 ? bookingsResponse.json() : null;
    const listingOk = recordBusinessCheck(bookingsResponse, {
      "booking list returns 200": response => response.status === 200,
      "booking list contains the new guest": () => Boolean(
        bookingsBody &&
        Array.isArray(bookingsBody.data) &&
        bookingsBody.data.some(booking =>
          booking.customerName === customerName &&
          booking.roomId === roomId &&
          booking.status === "CONFIRMED"
        )
      )
    }, "booking_verify_listing");

    bookingFlowSuccess.add(bookingOk && availabilityOk && listingOk);
    bookingFlowDuration.add(Date.now() - startedAt);
  }
}
