import assert from "node:assert/strict";

import { sendSms } from "../lib/sms/service";
import { getSmsConfig } from "../lib/sms/config";
let passed = 0;
let failed = 0;

const testPhone = "+5583900000000";
const blockedPhone = "+5583900000001";

async function test(
  name: string,
  callback: () => Promise<void>
) {
  try {
    await callback();

    passed++;

    console.log(`[PASSED] ${name}`);
  } catch (error) {
    failed++;

    console.error(`[FAILED] ${name}`);
    console.error(error);
  }
}

async function main() {
  console.log("=== SMS SERVICE TEST SUITE ===");

  // Use synthetic configuration.
  // Never use real credentials in automated tests.
  process.env.SMS_MODE = "mock";
  process.env.SMS_TEST_MODE = "true";
  process.env.SMS_PRODUCTION_ENABLED = "false";

  process.env.TWILIO_ACCOUNT_SID =
    "AC00000000000000000000000000000000";

  process.env.TWILIO_AUTH_TOKEN =
    "fake-test-token";

  process.env.TWILIO_PHONE_NUMBER =
    "+12025550100";

  process.env.SMS_TEST_PHONE_NUMBER =
    testPhone;

  // Block external HTTP requests.
  globalThis.fetch = async () => {
    throw new Error(
      "External requests are forbidden during tests."
    );
  };

  // TEST 01
  await test("Mock configuration", async () => {
    const config = getSmsConfig();

    assert.equal(config.mode, "mock");
    assert.equal(config.productionEnabled, false);
  });

  // TEST 02
  await test("Successful mock message", async () => {
    const result = await sendSms({
      to: testPhone,
      body: "Teste de amigo secreto.",
      referenceId: "test-001",
    });

    assert.equal(result.success, true);
    assert.equal(result.status, "simulated");
    assert.equal(result.simulated, true);
    assert.equal(result.mode, "mock");
    assert.equal(result.referenceId, "test-001");

    assert.ok(
      result.providerId?.startsWith("mock_")
    );
  });

  // TEST 03
  await test("Invalid phone rejected", async () => {
    const result = await sendSms({
      to: "123",
      body: "Test message",
    });

    assert.equal(result.success, false);
    assert.equal(result.errorCode, "INVALID_PHONE");
  });

  // TEST 04
  await test("Empty message rejected", async () => {
    const result = await sendSms({
      to: testPhone,
      body: "   ",
    });

    assert.equal(result.success, false);
    assert.equal(result.errorCode, "INVALID_MESSAGE");
  });

  // TEST 05
  await test("Oversized message rejected", async () => {
    const result = await sendSms({
      to: testPhone,
      body: "A".repeat(1601),
    });

    assert.equal(result.success, false);
    assert.equal(result.errorCode, "INVALID_MESSAGE");
  });

  // TEST 06
  await test("Unique mock identifiers", async () => {
    const first = await sendSms({
      to: testPhone,
      body: "First message",
    });

    const second = await sendSms({
      to: testPhone,
      body: "Second message",
    });

    assert.notEqual(
      first.providerId,
      second.providerId
    );
  });

  // TEST 07
  await test("Invalid operation mode", async () => {
    process.env.SMS_MODE = "invalid";

    try {
      assert.throws(
        () => getSmsConfig(),
        /^Error: INVALID_SMS_MODE$/
      );
    } finally {
      process.env.SMS_MODE = "mock";
    }
  });

  // TEST 08
  await test("Production mode disabled", async () => {
    process.env.SMS_MODE = "production";

    try {
      await assert.rejects(
        () =>
          sendSms({
            to: testPhone,
            body: "Production test",
          }),
        /^Error: SMS_PRODUCTION_DISABLED$/
      );
    } finally {
      process.env.SMS_MODE = "mock";
    }
  });

  // TEST 09
  await test("Unauthorized test recipient", async () => {
    process.env.SMS_MODE = "trial";

    try {
      const result = await sendSms({
        to: blockedPhone,
        body: "Blocked message",
      });

      assert.equal(result.success, false);

      assert.equal(
        result.errorCode,
        "TEST_RECIPIENT_BLOCKED"
      );
    } finally {
      process.env.SMS_MODE = "mock";
    }
  });

  // TEST 10
  await test("Trial requires test mode", async () => {
    process.env.SMS_MODE = "trial";
    process.env.SMS_TEST_MODE = "false";

    try {
      assert.throws(
        () => getSmsConfig(),
        /^Error: SMS_TRIAL_REQUIRES_TEST_MODE$/
      );
    } finally {
      process.env.SMS_MODE = "mock";
      process.env.SMS_TEST_MODE = "true";
    }
  });

  console.log("\n=== FINAL RESULT ===");
  console.log("Passed:", passed);
  console.log("Failed:", failed);
  console.log("Total:", passed + failed);

  if (failed > 0) {
    process.exitCode = 1;
  } else {
    console.log("SMS SERVICE: PASSED");
  }
}

main().catch(() => {
  console.error("Unexpected test suite failure.");
  process.exitCode = 1;
});
