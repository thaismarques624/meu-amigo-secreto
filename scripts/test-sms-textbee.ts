import assert from "node:assert/strict";

import { getSmsConfig } from "../lib/sms/config";
import { sendSms } from "../lib/sms/service";

import {
  textbeeSmsProvider,
  parseTextbeeResponse,
  classifyTextbeeError,
} from "../lib/sms/providers/textbee";

const ENV_KEYS = [
  "SMS_MODE",
  "SMS_PROVIDER",
  "SMS_TEST_MODE",
  "SMS_PRODUCTION_ENABLED",
  "SMS_TEST_PHONE_NUMBER",
  "TEXTBEE_API_KEY",
  "TEXTBEE_DEVICE_ID",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_PHONE_NUMBER",
];

const savedEnv = new Map(
  ENV_KEYS.map((key) => [
    key,
    process.env[key],
  ])
);

const originalFetch = globalThis.fetch;

const DEVICE_ID = "664a9b8cd0e1f2a3b4c5d6e7";
const BATCH_ID = "66b1f2c3a4d5e6f7a8b9c0d2";
const API_KEY = "dummy-textbee-test-key";

const request = {
  to: "+5583900000001",
  body: "Mensagem ficticia de teste.",
  referenceId:
    "81001400-0000-4000-8000-000000000001",
};

let passed = 0;
let failed = 0;
let interceptedRequests = 0;

function configureTextbee(): void {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }

  process.env.SMS_MODE = "production";
  process.env.SMS_PROVIDER = "textbee";
  process.env.SMS_TEST_MODE = "false";
  process.env.SMS_PRODUCTION_ENABLED = "true";
  process.env.TEXTBEE_API_KEY = API_KEY;
  process.env.TEXTBEE_DEVICE_ID = DEVICE_ID;
}

function successPayload() {
  return {
    data: {
      success: true,
      smsBatchId: BATCH_ID,
      recipientCount: 1,
    },
  };
}

function mockResponse(
  status: number,
  payload: unknown
): void {
  globalThis.fetch = async () => {
    interceptedRequests++;

    return new Response(
      JSON.stringify(payload),
      {
        status,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  };
}

async function test(
  name: string,
  execute: () => void | Promise<void>
): Promise<void> {
  configureTextbee();

  globalThis.fetch = async () => {
    interceptedRequests++;
    throw new Error("UNEXPECTED_FETCH");
  };

  try {
    await execute();
    passed++;
    console.log(`PASS | ${name}`);
  } catch {
    failed++;
    console.error(`FAIL | ${name}`);
  }
}

async function main(): Promise<void> {
  console.log(
    "=== TEXTBEE PROVIDER TEST SUITE ==="
  );

  await test("T01 - Independent configuration", () => {
    const config = getSmsConfig();

    assert.equal(config.mode, "production");
    assert.equal(config.textbeeApiKey, API_KEY);
    assert.equal(config.textbeeDeviceId, DEVICE_ID);
    assert.equal(config.accountSid, null);
    assert.equal(config.authToken, null);
    assert.equal(config.from, null);
  });

  await test("T02 - Missing API key", () => {
    delete process.env.TEXTBEE_API_KEY;

    assert.throws(
      getSmsConfig,
      /TEXTBEE_API_KEY_NOT_CONFIGURED/
    );
  });

  await test("T03 - Missing device ID", () => {
    delete process.env.TEXTBEE_DEVICE_ID;

    assert.throws(
      getSmsConfig,
      /TEXTBEE_DEVICE_ID_NOT_CONFIGURED/
    );
  });

  await test("T04 - Production disabled", async () => {
    process.env.SMS_PRODUCTION_ENABLED = "false";

    await assert.rejects(
      () => sendSms(request),
      /SMS_PRODUCTION_DISABLED/
    );
  });

  await test("T05 - Test mode conflict", async () => {
    process.env.SMS_TEST_MODE = "true";

    await assert.rejects(
      () => sendSms(request),
      /SMS_PRODUCTION_TEST_MODE_CONFLICT/
    );
  });

  await test("T06 - Trial blocked", async () => {
    process.env.SMS_MODE = "trial";

    await assert.rejects(
      () => sendSms(request),
      /SMS_PROVIDER_MODE_CONFLICT/
    );
  });

  await test("T07 - Mock blocked", async () => {
    process.env.SMS_MODE = "mock";

    await assert.rejects(
      () => sendSms(request),
      /SMS_PROVIDER_MODE_CONFLICT/
    );
  });

  await test("T08 - Invalid device ID", async () => {
    process.env.TEXTBEE_DEVICE_ID = "invalid";

    await assert.rejects(
      () => sendSms(request),
      /INVALID_TEXTBEE_CONFIGURATION/
    );
  });

  await test("T09 - Invalid phone", async () => {
    const before = interceptedRequests;

    const result = await sendSms({
      ...request,
      to: "123",
    });

    assert.equal(result.status, "failed");
    assert.equal(result.errorCode, "INVALID_PHONE");
    assert.equal(interceptedRequests, before);
  });

  await test("T10 - Foreign phone blocked", async () => {
    const before = interceptedRequests;

    const result = await sendSms({
      ...request,
      to: "+12015550123",
    });

    assert.equal(result.errorCode, "INVALID_PHONE");
    assert.equal(interceptedRequests, before);
  });

  await test("T11 - Empty message", async () => {
    const before = interceptedRequests;

    const result = await sendSms({
      ...request,
      body: " ",
    });

    assert.equal(result.errorCode, "INVALID_MESSAGE");
    assert.equal(interceptedRequests, before);
  });

  await test("T12 - Oversized message", async () => {
    const before = interceptedRequests;

    const result = await sendSms({
      ...request,
      body: "A".repeat(1601),
    });

    assert.equal(result.errorCode, "INVALID_MESSAGE");
    assert.equal(interceptedRequests, before);
  });

  await test("T13 - Missing reference", async () => {
    const before = interceptedRequests;

    const result = await sendSms({
      ...request,
      referenceId: undefined,
    });

    assert.equal(
      result.errorCode,
      "INVALID_SMS_REFERENCE"
    );

    assert.equal(interceptedRequests, before);
  });

  await test("T14 - Invalid reference", async () => {
    const before = interceptedRequests;

    const result = await sendSms({
      ...request,
      referenceId: "invalid",
    });

    assert.equal(
      result.errorCode,
      "INVALID_SMS_REFERENCE"
    );

    assert.equal(interceptedRequests, before);
  });

  await test("T15 - HTTP request contract", async () => {
    const before = interceptedRequests;

    globalThis.fetch = async (url, options) => {
      interceptedRequests++;

      assert.equal(
        String(url),
        "https://api.textbee.dev/api/v1/gateway/send-sms"
      );

      assert.equal(options?.method, "POST");
      assert.equal(options?.redirect, "error");
      assert.equal(options?.cache, "no-store");
      assert.ok(options?.signal);

      const headers = new Headers(options?.headers);

      assert.equal(headers.get("x-api-key"), API_KEY);

      assert.equal(
        headers.get("Idempotency-Key"),
        request.referenceId
      );

      assert.equal(
        headers.get("Content-Type"),
        "application/json"
      );

      assert.deepEqual(
        JSON.parse(String(options?.body)),
        {
          deviceId: DEVICE_ID,
          recipients: [request.to],
          message: request.body,
        }
      );

      return new Response(
        JSON.stringify(successPayload()),
        { status: 200 }
      );
    };

    const result = await sendSms(request);

    assert.equal(result.success, true);
    assert.equal(result.status, "queued");
    assert.equal(result.providerId, BATCH_ID);
    assert.equal(interceptedRequests, before + 1);
  });

  await test("T16 - Accepted is not delivered", async () => {
    mockResponse(200, successPayload());

    const result = await sendSms(request);

    assert.equal(result.status, "queued");
    assert.equal(result.simulated, false);
    assert.equal(result.mode, "production");
    assert.equal(result.referenceId, request.referenceId);
    assert.equal(result.errorCode, null);
  });

  await test("T17 - Invalid response structure", () => {
    assert.throws(
      () => parseTextbeeResponse(null),
      /INVALID_TEXTBEE_RESPONSE/
    );
  });

  await test("T18 - Invalid batch identifier", () => {
    const payload = successPayload();
    payload.data.smsBatchId = "invalid";

    assert.throws(
      () => parseTextbeeResponse(payload),
      /INVALID_TEXTBEE_RESPONSE/
    );
  });

  await test("T19 - Recipient count mismatch", () => {
    const payload = successPayload();
    payload.data.recipientCount = 2;

    assert.throws(
      () => parseTextbeeResponse(payload),
      /INVALID_TEXTBEE_RESPONSE/
    );
  });

  await test("T20 - Unsuccessful API payload", () => {
    const payload = successPayload();
    payload.data.success = false;

    assert.throws(
      () => parseTextbeeResponse(payload),
      /INVALID_TEXTBEE_RESPONSE/
    );
  });

  await test("T21 - Invalid success payload", async () => {
    mockResponse(200, { unexpected: true });

    const result = await sendSms(request);

    assert.equal(result.success, false);
    assert.equal(result.status, "unknown");
    assert.equal(result.providerId, null);
  });

  await test("T22 - Invalid JSON", async () => {
    globalThis.fetch = async () => {
      interceptedRequests++;

      return new Response(
        "invalid json",
        { status: 200 }
      );
    };

    const result = await sendSms(request);

    assert.equal(result.status, "unknown");
  });

  const httpCases = [
    [401, "failed", "TEXTBEE_AUTH_REJECTED"],
    [403, "failed", "TEXTBEE_AUTH_REJECTED"],
    [429, "failed", "TEXTBEE_LIMIT_REACHED"],
    [409, "unknown", "TEXTBEE_REQUEST_UNCERTAIN"],
    [422, "unknown", "TEXTBEE_IDEMPOTENCY_CONFLICT"],
    [503, "unknown", "TEXTBEE_UNAVAILABLE"],
    [500, "unknown", "TEXTBEE_HTTP_ERROR"],
    [400, "unknown", "TEXTBEE_HTTP_ERROR"],
  ] as const;

  for (const [index, item] of httpCases.entries()) {
    const [httpStatus, expectedStatus, errorCode] = item;

    await test(
      `T${23 + index} - HTTP ${httpStatus}`,
      async () => {
        const before = interceptedRequests;

        mockResponse(httpStatus, {
          message: "Private provider error",
        });

        const result = await sendSms(request);

        assert.equal(result.success, false);
        assert.equal(result.status, expectedStatus);
        assert.equal(result.errorCode, errorCode);
        assert.equal(result.providerId, null);

        assert.equal(
          interceptedRequests,
          before + 1
        );

        assert.ok(
          !JSON.stringify(result).includes(
            "Private provider error"
          )
        );
      }
    );
  }

  await test("T31 - Network failure", async () => {
    const before = interceptedRequests;

    globalThis.fetch = async () => {
      interceptedRequests++;
      throw new Error("NETWORK_FAILURE");
    };

    const result = await sendSms(request);

    assert.equal(result.status, "unknown");

    assert.equal(
      result.errorCode,
      "TEXTBEE_EXECUTION_UNKNOWN"
    );

    assert.equal(interceptedRequests, before + 1);
  });

  await test("T32 - Timeout without retry", async () => {
    const before = interceptedRequests;

    globalThis.fetch = async () => {
      interceptedRequests++;

      throw new DOMException(
        "Request timed out",
        "TimeoutError"
      );
    };

    const result = await sendSms(request);

    assert.equal(result.status, "unknown");
    assert.equal(interceptedRequests, before + 1);
  });

  await test("T33 - Sensitive error sanitized", async () => {
    globalThis.fetch = async () => {
      interceptedRequests++;

      throw new Error(
        `${API_KEY} ${request.to} ${request.body}`
      );
    };

    const result = await sendSms(request);
    const serialized = JSON.stringify(result);

    assert.ok(!serialized.includes(API_KEY));
    assert.ok(!serialized.includes(request.to));
    assert.ok(!serialized.includes(request.body));
  });

  await test("T34 - Direct adapter isolation", async () => {
    process.env.SMS_MODE = "mock";
    process.env.SMS_PROVIDER = "mock";

    const before = interceptedRequests;

    await assert.rejects(
      () => textbeeSmsProvider.send(request),
      /TEXTBEE_SEND_NOT_AUTHORIZED/
    );

    assert.equal(interceptedRequests, before);
  });

  await test("T35 - Unknown HTTP classification", () => {
    assert.deepEqual(
      classifyTextbeeError(502),
      {
        status: "unknown",
        errorCode: "TEXTBEE_HTTP_ERROR",
      }
    );
  });

  await test("T36 - Mock does not call Textbee", async () => {
    process.env.SMS_MODE = "mock";
    process.env.SMS_PROVIDER = "mock";

    const before = interceptedRequests;

    const result = await sendSms(request);

    assert.equal(result.status, "simulated");
    assert.equal(result.simulated, true);
    assert.equal(interceptedRequests, before);
  });

  console.log(
    "\n=== TEXTBEE TEST SUMMARY ==="
  );

  console.table({
    total: passed + failed,
    passed,
    failed,
    interceptedRequests,
    realSmsSent: 0,
  });

  if (failed > 0) {
    process.exitCode = 1;
  } else {
    console.log("TEXTBEE TESTS PASSED");
  }
}

main()
  .catch(() => {
    console.error("TEXTBEE TEST SUITE FAILED");
    process.exitCode = 1;
  })
  .finally(() => {
    globalThis.fetch = originalFetch;

    for (const [key, value] of savedEnv) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
