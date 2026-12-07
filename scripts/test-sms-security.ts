import assert from "node:assert/strict";

import { getSmsConfig } from "../lib/sms/config";

const ENV_KEYS = [
  "SMS_MODE",
  "SMS_TEST_MODE",
  "SMS_PRODUCTION_ENABLED",
  "SMS_TRIAL_TEMPLATE",
  "SMS_TEST_PHONE_NUMBER",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_PHONE_NUMBER",
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

type TestEnvironment = Partial<
  Record<EnvKey, string | undefined>
>;

const originalEnvironment = new Map(
  ENV_KEYS.map((key) => [
    key,
    process.env[key],
  ])
);

const BASE_ENV: TestEnvironment = {
  SMS_MODE: "mock",
  SMS_TEST_MODE: "true",
  SMS_PRODUCTION_ENABLED: "false",
  SMS_TRIAL_TEMPLATE: "sms_event_notifications",

  // Synthetic credentials.
  // Never use real credentials in unit tests.

  TWILIO_ACCOUNT_SID: `AC${"0".repeat(32)}`,
  TWILIO_AUTH_TOKEN: "fake-test-token",
  TWILIO_PHONE_NUMBER: "+12025550100",
  SMS_TEST_PHONE_NUMBER: "+5583900000000",
};

const PRODUCTION_ENV: TestEnvironment = {
  SMS_MODE: "production",
  SMS_TEST_MODE: "false",
  SMS_PRODUCTION_ENABLED: "true",
};

const TRIAL_ENV: TestEnvironment = {
  SMS_MODE: "trial",
  SMS_TEST_MODE: "true",
  SMS_PRODUCTION_ENABLED: "false",
};

let passed = 0;
let failed = 0;

function restoreEnvironment(): void {
  for (const key of ENV_KEYS) {
    const value = originalEnvironment.get(key);

    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function configureEnvironment(
  overrides: TestEnvironment = {}
): void {
  const environment = {
    ...BASE_ENV,
    ...overrides,
  };

  for (const key of ENV_KEYS) {
    const value = environment[key];

    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function test(
  name: string,
  execute: () => void
): void {
  try {
    configureEnvironment();

    execute();

    passed++;

    console.log(`[PASSED] ${name}`);
  } catch (error) {
    failed++;

    console.error(`[FAILED] ${name}`);

    if (error instanceof Error) {
      console.error(error.message);
    }
  } finally {
    restoreEnvironment();
  }
}

function expectBlocked(
  environment: TestEnvironment,
  expectedError: string
): void {
  configureEnvironment(environment);

  assert.throws(
    () => getSmsConfig(),
    {
      name: "Error",
      message: expectedError,
    }
  );
}

function main(): void {
  console.log(
    "\n=== SMS SECURITY TEST SUITE ===\n"
  );

  // T01

  test("T01 - Mock without credentials", () => {
    configureEnvironment({
      TWILIO_ACCOUNT_SID: undefined,
      TWILIO_AUTH_TOKEN: undefined,
      TWILIO_PHONE_NUMBER: undefined,
    });

    const config = getSmsConfig();

    assert.equal(config.mode, "mock");
    assert.equal(config.accountSid, null);
    assert.equal(config.authToken, null);
    assert.equal(config.from, null);
  });

  // T02

  test("T02 - Invalid SMS mode", () => {
    expectBlocked(
      {
        SMS_MODE: "invalid",
      },
      "INVALID_SMS_MODE"
    );
  });

  // T03

  test("T03 - Production disabled", () => {
    expectBlocked(
      {
        ...PRODUCTION_ENV,
        SMS_PRODUCTION_ENABLED: "false",
      },
      "SMS_PRODUCTION_DISABLED"
    );
  });

  // T04

  test("T04 - Production authorization missing", () => {
    expectBlocked(
      {
        ...PRODUCTION_ENV,
        SMS_PRODUCTION_ENABLED: undefined,
      },
      "SMS_PRODUCTION_DISABLED"
    );
  });

  // T05

  test("T05 - Invalid production authorization", () => {
    expectBlocked(
      {
        ...PRODUCTION_ENV,
        SMS_PRODUCTION_ENABLED: "yes",
      },
      "SMS_PRODUCTION_DISABLED"
    );
  });

  // T06

  test("T06 - Production with test mode enabled", () => {
    expectBlocked(
      {
        ...PRODUCTION_ENV,
        SMS_TEST_MODE: "true",
      },
      "SMS_PRODUCTION_TEST_MODE_CONFLICT"
    );
  });

  // T07

  test("T07 - Production with missing test mode", () => {
    expectBlocked(
      {
        ...PRODUCTION_ENV,
        SMS_TEST_MODE: undefined,
      },
      "INVALID_SMS_TEST_MODE"
    );
  });

  // T08

  test("T08 - Production with invalid test mode", () => {
    expectBlocked(
      {
        ...PRODUCTION_ENV,
        SMS_TEST_MODE: "invalid",
      },
      "INVALID_SMS_TEST_MODE"
    );
  });

  // T09

  test("T09 - Valid production configuration", () => {
    configureEnvironment(PRODUCTION_ENV);

    const config = getSmsConfig();

    assert.equal(config.mode, "production");
    assert.equal(config.productionEnabled, true);
    assert.equal(config.testMode, false);
  });

  // T10

  test("T10 - Trial without test mode", () => {
    expectBlocked(
      {
        ...TRIAL_ENV,
        SMS_TEST_MODE: "false",
      },
      "SMS_TRIAL_REQUIRES_TEST_MODE"
    );
  });

  // T11

  test("T11 - Invalid trial template", () => {
    expectBlocked(
      {
        ...TRIAL_ENV,
        SMS_TRIAL_TEMPLATE: "custom_message",
      },
      "INVALID_SMS_TRIAL_TEMPLATE"
    );
  });

  // T12

  test("T12 - Missing trial recipient", () => {
    expectBlocked(
      {
        ...TRIAL_ENV,
        SMS_TEST_PHONE_NUMBER: undefined,
      },
      "INVALID_SMS_TEST_PHONE_NUMBER"
    );
  });

  // T13

  test("T13 - Invalid trial recipient", () => {
    expectBlocked(
      {
        ...TRIAL_ENV,
        SMS_TEST_PHONE_NUMBER: "123",
      },
      "INVALID_SMS_TEST_PHONE_NUMBER"
    );
  });

  // T14

  test("T14 - Trial recipient equals sender", () => {
    expectBlocked(
      {
        ...TRIAL_ENV,
        SMS_TEST_PHONE_NUMBER:
          BASE_ENV.TWILIO_PHONE_NUMBER,
      },
      "INVALID_SMS_TEST_RECIPIENT"
    );
  });

  // T15

  test("T15 - Valid trial configuration", () => {
    configureEnvironment(TRIAL_ENV);

    const config = getSmsConfig();

    assert.equal(config.mode, "trial");
    assert.equal(config.testMode, true);
    assert.equal(config.productionEnabled, false);

    assert.equal(
      config.trialTemplate,
      "sms_event_notifications"
    );
  });

  // T16

  test("T16 - Production without credentials", () => {
    expectBlocked(
      {
        ...PRODUCTION_ENV,
        TWILIO_ACCOUNT_SID: undefined,
        TWILIO_AUTH_TOKEN: undefined,
        TWILIO_PHONE_NUMBER: undefined,
      },
      "INVALID_TWILIO_ACCOUNT_SID"
    );
  });

  console.log("\n=== SECURITY TEST SUMMARY ===\n");

  console.table({
    total: passed + failed,
    passed,
    failed,
    realSmsSent: 0,
  });

  if (failed > 0) {
    console.error("SMS SECURITY: FAILED");

    process.exitCode = 1;
  } else {
    console.log("SMS SECURITY: PASSED");
  }
}

try {
  main();
} finally {
  restoreEnvironment();
}