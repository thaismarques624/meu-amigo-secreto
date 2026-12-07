import assert from "node:assert/strict";

import {
  parseSmsGroupSummary,
  SmsSummaryError,
} from "../lib/sms/summary";

const GROUP_ID =
  "79001000-0000-4000-8000-000000000001";

const OTHER_GROUP_ID =
  "79001000-0000-4000-8000-000000000002";

const NOW = "2026-12-02T20:00:00.000Z";

function createSummary(
  overrides: Record<string, unknown> = {}
) {
  return {
    success: true,

    group_id: GROUP_ID,
    group_status: "drawn",

    participants: 3,
    total_results: 3,
    total_attempts: 0,

    pending: 3,
    processing: 0,
    simulated: 0,

    accepted: 0,
    queued: 0,
    sending: 0,
    sent: 0,
    delivered: 0,

    failed: 0,
    undelivered: 0,
    unknown: 0,

    total_failures: 0,

    delivery_rate: 0,
    processing_rate: 0,

    last_update: NOW,

    ...overrides,
  };
}

let passed = 0;
let failed = 0;

function test(
  name: string,
  execute: () => void
) {
  try {
    execute();

    passed++;

    console.log(`PASS | ${name}`);
  } catch {
    failed++;

    console.error(`FAIL | ${name}`);
  }
}

function expectError(
  value: unknown,
  code: string
) {
  assert.throws(
    () => parseSmsGroupSummary(
      value,
      GROUP_ID
    ),

    (error: unknown) =>
      error instanceof SmsSummaryError &&
      error.code === code
  );
}

// T01 — Pending messages

test("T01 - Valid pending summary", () => {
  const result = parseSmsGroupSummary(
    createSummary(),
    GROUP_ID
  );

  assert.equal(result.participants, 3);
  assert.equal(result.pending, 3);
  assert.equal(result.totalResults, 3);
  assert.equal(result.processingRate, 0);
});

// T02 — Draft group

test("T02 - Valid draft summary", () => {
  const result = parseSmsGroupSummary(
    createSummary({
      group_status: "draft",
      total_results: 0,
      pending: 0,
      last_update: null,
    }),
    GROUP_ID
  );

  assert.equal(result.groupStatus, "draft");
  assert.equal(result.totalResults, 0);
  assert.equal(result.lastUpdate, null);
});

// T03 — Fully simulated group

test("T03 - Complete simulation", () => {
  const result = parseSmsGroupSummary(
    createSummary({
      pending: 0,
      simulated: 3,
      total_attempts: 3,
      processing_rate: 100,
    }),
    GROUP_ID
  );

  assert.equal(result.simulated, 3);
  assert.equal(result.processingRate, 100);
  assert.equal(result.deliveryRate, 0);
  assert.equal(result.delivered, 0);
});

// T04 — Partial simulation

test("T04 - Partial simulation", () => {
  const result = parseSmsGroupSummary(
    createSummary({
      pending: 1,
      simulated: 2,
      total_attempts: 2,
      processing_rate: 66.67,
    }),
    GROUP_ID
  );

  assert.equal(result.pending, 1);
  assert.equal(result.simulated, 2);
  assert.equal(result.processingRate, 66.67);
});

// T05 — Active processing

test("T05 - Active processing", () => {
  const result = parseSmsGroupSummary(
    createSummary({
      pending: 1,
      processing: 1,
      simulated: 1,
      total_attempts: 2,
      processing_rate: 33.33,
    }),
    GROUP_ID
  );

  assert.equal(result.processing, 1);
  assert.equal(result.processingRate, 33.33);
});

// T06 — Confirmed production delivery

test("T06 - Production delivery", () => {
  const result = parseSmsGroupSummary(
    createSummary({
      pending: 0,
      delivered: 3,
      total_attempts: 3,
      processing_rate: 100,
      delivery_rate: 100,
    }),
    GROUP_ID
  );

  assert.equal(result.delivered, 3);
  assert.equal(result.deliveryRate, 100);
});

// T07 — Failure and unknown status

test("T07 - Failures and unknown", () => {
  const result = parseSmsGroupSummary(
    createSummary({
      pending: 0,
      failed: 1,
      undelivered: 1,
      unknown: 1,
      total_attempts: 3,
      total_failures: 2,
      processing_rate: 100,
    }),
    GROUP_ID
  );

  assert.equal(result.totalFailures, 2);
  assert.equal(result.unknown, 1);
  assert.equal(result.deliveryRate, 0);
});

// T08 — Invalid response

test("T08 - Reject null response", () => {
  expectError(
    null,
    "INVALID_SUMMARY_RESPONSE"
  );
});

// T09 — Unsuccessful response

test("T09 - Reject unsuccessful response", () => {
  expectError(
    createSummary({ success: false }),
    "INVALID_SUMMARY_RESPONSE"
  );
});

// T10 — Group isolation

test("T10 - Reject different group", () => {
  expectError(
    createSummary({
      group_id: OTHER_GROUP_ID,
    }),
    "SUMMARY_GROUP_MISMATCH"
  );
});

// T11 — Invalid group status

test("T11 - Reject invalid group status", () => {
  expectError(
    createSummary({
      group_status: "invalid",
    }),
    "INVALID_GROUP_STATUS"
  );
});

// T12 — Negative count

test("T12 - Reject negative count", () => {
  expectError(
    createSummary({ pending: -1 }),
    "INVALID_SUMMARY_COUNT"
  );
});

// T13 — Fractional count

test("T13 - Reject fractional count", () => {
  expectError(
    createSummary({ pending: 1.5 }),
    "INVALID_SUMMARY_COUNT"
  );
});

// T14 — Incorrect count type

test("T14 - Reject string count", () => {
  expectError(
    createSummary({ pending: "3" }),
    "INVALID_SUMMARY_COUNT"
  );
});

// T15 — Invalid percentage

test("T15 - Reject percentage above 100", () => {
  expectError(
    createSummary({
      processing_rate: 101,
    }),
    "INVALID_SUMMARY_RATE"
  );
});

// T16 — Inconsistent status totals

test("T16 - Reject inconsistent totals", () => {
  expectError(
    createSummary({ pending: 2 }),
    "INCONSISTENT_SUMMARY_TOTAL"
  );
});

// T17 — Inconsistent failure totals

test("T17 - Reject inconsistent failures", () => {
  expectError(
    createSummary({ total_failures: 1 }),
    "INCONSISTENT_FAILURE_TOTAL"
  );
});

// T18 — Invalid draft state

test("T18 - Reject draft with results", () => {
  expectError(
    createSummary({
      group_status: "draft",
    }),
    "INVALID_DRAFT_SUMMARY"
  );
});

// T19 — Participant mismatch

test("T19 - Reject participant mismatch", () => {
  expectError(
    createSummary({ participants: 4 }),
    "INCONSISTENT_PARTICIPANT_TOTAL"
  );
});

// T20 — Missing attempts

test("T20 - Reject inconsistent attempts", () => {
  expectError(
    createSummary({
      pending: 0,
      simulated: 3,
      processing_rate: 100,
      total_attempts: 0,
    }),
    "INCONSISTENT_ATTEMPT_TOTAL"
  );
});

// T21 — Incorrect processing rate

test("T21 - Reject incorrect processing rate", () => {
  expectError(
    createSummary({
      processing_rate: 50,
    }),
    "INCONSISTENT_SUMMARY_RATE"
  );
});

// T22 — Simulation is not delivery

test("T22 - Reject simulated delivery rate", () => {
  expectError(
    createSummary({
      pending: 0,
      simulated: 3,
      total_attempts: 3,
      processing_rate: 100,
      delivery_rate: 100,
    }),
    "INCONSISTENT_SUMMARY_RATE"
  );
});

// T23 — Invalid date

test("T23 - Reject invalid date", () => {
  expectError(
    createSummary({
      last_update: "invalid-date",
    }),
    "INVALID_SUMMARY_DATE"
  );
});

// T24 — Missing update date

test("T24 - Reject missing update date", () => {
  expectError(
    createSummary({
      last_update: null,
    }),
    "INCONSISTENT_SUMMARY_DATE"
  );
});

// T25 — Privacy and field projection

test("T25 - Exclude confidential fields", () => {
  const result = parseSmsGroupSummary(
    createSummary({
      secret_friend_name: "Confidential",
      recipient_phone: "Confidential",
      processing_token: "Confidential",
      provider_id: "Confidential",
    }),
    GROUP_ID
  );

  assert.equal(
    Object.hasOwn(result, "secret_friend_name"),
    false
  );

  assert.equal(
    Object.hasOwn(result, "recipient_phone"),
    false
  );

  assert.equal(
    Object.hasOwn(result, "processing_token"),
    false
  );

  assert.equal(
    Object.hasOwn(result, "provider_id"),
    false
  );

  assert.equal(
    JSON.stringify(result).includes("Confidential"),
    false
  );
});

console.log("\n=== SMS SUMMARY TEST RESULTS ===");

console.log(
  JSON.stringify(
    {
      total: passed + failed,
      passed,
      failed,
      realSmsSent: 0,
    },
    null,
    2
  )
);

if (failed > 0) {
  process.exitCode = 1;
} else {
  console.log("\nSMS SUMMARY TESTS PASSED");
}