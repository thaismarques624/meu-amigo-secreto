import assert from "node:assert/strict";

import {
  resolveSmsProvider,
} from "../lib/sms/providers/selection";

let passed = 0;
let failed = 0;

function test(
  name: string,
  execute: () => void
): void {
  try {
    execute();
    passed++;
    console.log(`PASS | ${name}`);
  } catch {
    failed++;
    console.error(`FAIL | ${name}`);
  }
}

test("T01 - Default mock provider", () => {
  assert.equal(
    resolveSmsProvider("mock"),
    "mock"
  );
});

test("T02 - Default trial provider", () => {
  assert.equal(
    resolveSmsProvider("trial"),
    "twilio"
  );
});

test("T03 - Default production provider", () => {
  assert.equal(
    resolveSmsProvider("production"),
    "twilio"
  );
});

test("T04 - Explicit mock provider", () => {
  assert.equal(
    resolveSmsProvider("mock", "mock"),
    "mock"
  );
});

test("T05 - Twilio trial", () => {
  assert.equal(
    resolveSmsProvider("trial", "twilio"),
    "twilio"
  );
});

test("T06 - Twilio production", () => {
  assert.equal(
    resolveSmsProvider("production", "twilio"),
    "twilio"
  );
});

test("T07 - Textbee production", () => {
  assert.equal(
    resolveSmsProvider("production", "textbee"),
    "textbee"
  );
});

test("T08 - Block Twilio in mock mode", () => {
  assert.throws(
    () => resolveSmsProvider("mock", "twilio"),
    /SMS_PROVIDER_MODE_CONFLICT/
  );
});

test("T09 - Block Textbee in mock mode", () => {
  assert.throws(
    () => resolveSmsProvider("mock", "textbee"),
    /SMS_PROVIDER_MODE_CONFLICT/
  );
});

test("T10 - Block Textbee in trial mode", () => {
  assert.throws(
    () => resolveSmsProvider("trial", "textbee"),
    /SMS_PROVIDER_MODE_CONFLICT/
  );
});

test("T11 - Block mock in production", () => {
  assert.throws(
    () => resolveSmsProvider("production", "mock"),
    /SMS_PROVIDER_MODE_CONFLICT/
  );
});

test("T12 - Block mock in trial mode", () => {
  assert.throws(
    () => resolveSmsProvider("trial", "mock"),
    /SMS_PROVIDER_MODE_CONFLICT/
  );
});

test("T13 - Reject unknown provider", () => {
  assert.throws(
    () => resolveSmsProvider("production", "invalid"),
    /INVALID_SMS_PROVIDER/
  );
});

test("T14 - Normalize whitespace", () => {
  assert.equal(
    resolveSmsProvider("production", " textbee "),
    "textbee"
  );
});

test("T15 - Empty provider uses default", () => {
  assert.equal(
    resolveSmsProvider("mock", ""),
    "mock"
  );
});

console.log("\n=== PROVIDER SELECTION SUMMARY ===");

console.table({
  total: passed + failed,
  passed,
  failed,
  realSmsSent: 0,
});

process.exitCode = failed > 0 ? 1 : 0;