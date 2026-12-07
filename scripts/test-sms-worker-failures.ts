import assert from "node:assert/strict";

import { createSmsWorker } from "../lib/sms/worker";

import {
  buildSecretSantaMessage,
} from "../lib/sms/message";

import type {
  SmsWorkerDependencies,
} from "../lib/sms/worker-dependencies";

import type {
  ClaimedSms,
  FinishSmsAttemptInput,
} from "../lib/sms/repository";

import type {
  SmsConfig,
  SmsRequest,
  SmsResult,
} from "../lib/sms/types";

// ==================================================
// SYNTHETIC FIXTURES
// ==================================================

function uuid(number: number): string {
  return (
    "00000000-0000-4000-8000-" +
    String(number).padStart(12, "0")
  );
}

const GROUP_ID = uuid(9999);

const MOCK_CONFIG: SmsConfig = {
  mode: "mock",
  accountSid: null,
  authToken: null,
  from: null,
  testPhone: null,
  trialTemplate: "sms_event_notifications",
  productionEnabled: false,
  testMode: true,
};

function makeClaims(count: number): ClaimedSms[] {
  return Array.from(
    { length: count },
    (_, index) => ({
      resultId: uuid(index * 10 + 1),
      attemptId: uuid(index * 10 + 2),
      claimToken: uuid(index * 10 + 3),
      attemptNumber: 1,
      mode: "mock",
      recipientPhone: "+5583900000000",
      recipientName: "Maria Teste",
      secretFriendName: "Joao Teste",
    })
  );
}

function mockSuccess(
  request: SmsRequest,
  index = 1
): SmsResult {
  return {
    success: true,
    mode: "mock",
    status: "simulated",
    providerId: `mock_${uuid(5000 + index)}`,
    referenceId: request.referenceId,
    simulated: true,
    segments: 1,
    errorCode: null,
    errorMessage: null,
    createdAt: "2026-12-02T12:00:00.000Z",
  };
}

// ==================================================
// TEST HARNESS
// ==================================================

function createHarness(count = 3) {
  const claims = makeClaims(count);

  const sendCalls: SmsRequest[] = [];

  const finishCalls: FinishSmsAttemptInput[] = [];

  let claimCalls = 0;

  const dependencies: SmsWorkerDependencies = {
    getConfig: () => ({
      ...MOCK_CONFIG,
    }),

    buildMessage: buildSecretSantaMessage,

    claim: async () => {
      claimCalls++;

      return claims;
    },

    send: async (request) => {
      sendCalls.push(request);

      return mockSuccess(
        request,
        sendCalls.length
      );
    },

    finish: async (input) => {
      finishCalls.push(input);

      const claim = claims.find(
        (item) =>
          item.resultId === input.resultId
      );

      if (!claim) {
        throw new Error("CLAIM_NOT_FOUND");
      }

      return {
        success: true,
        alreadyFinished: false,
        resultId: input.resultId,
        attemptId: claim.attemptId,
        status: input.status,
      };
    },

    now: () => Date.now(),
  };

  return {
    claims,
    dependencies,
    sendCalls,
    finishCalls,
    getClaimCalls: () => claimCalls,
  };
}

// ==================================================
// TEST HELPERS
// ==================================================

let passed = 0;
let failed = 0;
let networkCalls = 0;

async function test(
  name: string,
  execute: () => void | Promise<void>
): Promise<void> {
  try {
    await execute();

    passed++;

    console.log(`[PASSED] ${name}`);
  } catch (error) {
    failed++;

    console.error(`[FAILED] ${name}`);

    if (error instanceof Error) {
      console.error(error.message);
    }
  }
}

// ==================================================
// TEST SUITE
// ==================================================

async function main(): Promise<void> {
  console.log(
    "\n=== SMS WORKER FAILURE TEST SUITE ===\n"
  );

  // T01 - Configuration failure.

  await test("T01 - Configuration failure", async () => {
    const h = createHarness();

    h.dependencies.getConfig = () => {
      throw new Error("INVALID_SMS_MODE");
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    await assert.rejects(
      () => worker({ groupId: GROUP_ID }),
      {
        message: "INVALID_SMS_MODE",
      }
    );

    assert.equal(h.getClaimCalls(), 0);
    assert.equal(h.sendCalls.length, 0);
    assert.equal(h.finishCalls.length, 0);
  });

  // T02 - Database unavailable during claim.

  await test("T02 - Claim database failure", async () => {
    const h = createHarness();

    h.dependencies.claim = async () => {
      throw new Error("DATABASE_UNAVAILABLE");
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    await assert.rejects(
      () => worker({ groupId: GROUP_ID }),
      {
        message: "DATABASE_UNAVAILABLE",
      }
    );

    assert.equal(h.sendCalls.length, 0);
    assert.equal(h.finishCalls.length, 0);
  });

  // T03 - Invalid participant name.

  await test("T03 - Invalid participant name", async () => {
    const h = createHarness();

    h.claims[0].recipientName = "";

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.failed, 1);
    assert.equal(result.simulated, 2);
    assert.equal(result.processed, 3);

    assert.equal(h.sendCalls.length, 2);

    assert.equal(
      h.finishCalls[0].status,
      "failed"
    );

    assert.equal(
      h.finishCalls[0].errorCode,
      "INVALID_SMS_PARTICIPANT_NAME"
    );

    assert.equal(
      h.finishCalls[0].providerId,
      null
    );
  });

  // T04 - Unsupported message character.

  await test("T04 - Unsupported character", async () => {
    const h = createHarness(1);

    h.claims[0].secretFriendName = "Joao\u0000Silva";
    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.failed, 1);
    assert.equal(h.sendCalls.length, 0);

    assert.equal(
      h.finishCalls[0].errorCode,
      "UNSUPPORTED_SMS_CHARACTER"
    );
  });

  // T05 - Unexpected message generation error.

  await test("T05 - Message generation exception", async () => {
    const h = createHarness(1);

    h.dependencies.buildMessage = () => {
      throw new Error(
        "Sensitive internal message"
      );
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.failed, 1);

    assert.equal(
      h.finishCalls[0].errorCode,
      "MESSAGE_GENERATION_FAILED"
    );

    assert.equal(h.sendCalls.length, 0);
  });

  // T06 - Known service failure.

  await test("T06 - Known service failure", async () => {
    const h = createHarness(1);

    h.dependencies.send = async (request) => {
      h.sendCalls.push(request);

      return {
        ...mockSuccess(request),
        success: false,
        status: "failed",
        providerId: null,
        errorCode: "INVALID_PHONE",
      };
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.failed, 1);
    assert.equal(result.unknown, 0);

    assert.equal(
      h.finishCalls[0].errorCode,
      "INVALID_PHONE"
    );

    assert.equal(h.sendCalls.length, 1);
  });

  // T07 - Unsafe service error code.

  await test("T07 - Unsafe error sanitized", async () => {
    const h = createHarness(1);

    h.dependencies.send = async (request) => ({
      ...mockSuccess(request),
      success: false,
      status: "failed",
      providerId: null,
      errorCode: "Sensitive data with spaces",
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.failed, 1);

    assert.equal(
      h.finishCalls[0].errorCode,
      "SMS_PROCESSING_FAILED"
    );
  });

  // T08 - Unexpected service exception.

  await test("T08 - Service exception", async () => {
    const h = createHarness(1);

    h.dependencies.send = async (request) => {
      h.sendCalls.push(request);

      throw new Error("SERVICE_TIMEOUT");
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.unknown, 1);
    assert.equal(result.failed, 0);

    assert.equal(
      h.finishCalls[0].errorCode,
      "SMS_EXECUTION_UNKNOWN"
    );

    assert.equal(h.sendCalls.length, 1);
  });

  // T09 - Response mode mismatch.

  await test("T09 - Response mode mismatch", async () => {
    const h = createHarness(1);

    h.dependencies.send = async (request) => ({
      ...mockSuccess(request),
      mode: "production",
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.unknown, 1);

    assert.equal(
      h.finishCalls[0].errorCode,
      "INVALID_MOCK_RESPONSE"
    );

    assert.equal(
      h.finishCalls[0].providerId,
      null
    );
  });

  // T10 - Simulation flag mismatch.

  await test("T10 - Simulation flag mismatch", async () => {
    const h = createHarness(1);

    h.dependencies.send = async (request) => ({
      ...mockSuccess(request),
      simulated: false,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.unknown, 1);

    assert.equal(
      h.finishCalls[0].errorCode,
      "INVALID_MOCK_RESPONSE"
    );
  });

  // T11 - Reference ID mismatch.

  await test("T11 - Reference ID mismatch", async () => {
    const h = createHarness(1);

    h.dependencies.send = async (request) => ({
      ...mockSuccess(request),
      referenceId: uuid(999),
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.unknown, 1);

    assert.equal(
      h.finishCalls[0].errorCode,
      "INVALID_MOCK_RESPONSE"
    );
  });

  // T12 - Invalid provider identifier.

  await test("T12 - Invalid provider identifier", async () => {
    const h = createHarness(1);

    h.dependencies.send = async (request) => ({
      ...mockSuccess(request),
      providerId: "invalid-provider",
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.unknown, 1);

    assert.equal(
      h.finishCalls[0].errorCode,
      "UNEXPECTED_SMS_RESULT"
    );

    assert.equal(
      h.finishCalls[0].providerId,
      null
    );
  });

  // T13 - Unexpected provider status.

  await test("T13 - Unexpected provider status", async () => {
    const h = createHarness(1);

    h.dependencies.send = async (request) => ({
      ...mockSuccess(request),
      status: "delivered",
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.unknown, 1);
    assert.equal(result.simulated, 0);

    assert.equal(
      h.finishCalls[0].errorCode,
      "UNEXPECTED_SMS_RESULT"
    );
  });

  // T14 - Configuration changes after claim.

  await test("T14 - Runtime mode change blocked", async () => {
    const h = createHarness(1);

    let configCalls = 0;

    h.dependencies.getConfig = () => {
      configCalls++;

      return {
        ...MOCK_CONFIG,
        mode:
          configCalls === 1
            ? "mock"
            : "production",
      };
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(h.sendCalls.length, 0);
    assert.equal(result.unknown, 1);

    assert.equal(
      h.finishCalls[0].errorCode,
      "SMS_EXECUTION_UNKNOWN"
    );
  });

  // T15 - Persistence failure stops batch.

  await test("T15 - Persistence failure stops batch", async () => {
    const h = createHarness(3);

    h.dependencies.finish = async (input) => {
      h.finishCalls.push(input);

      throw new Error("DATABASE_UNAVAILABLE");
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.claimed, 3);
    assert.equal(result.processed, 1);
    assert.equal(result.simulated, 0);
    assert.equal(result.persistenceFailures, 1);
    assert.equal(result.unprocessed, 2);

    assert.equal(h.sendCalls.length, 1);
    assert.equal(h.finishCalls.length, 1);
  });

  // T16 - Wrong attempt identifier.

  await test("T16 - Attempt mismatch stops batch", async () => {
    const h = createHarness(3);

    h.dependencies.finish = async (input) => {
      h.finishCalls.push(input);

      return {
        success: true,
        alreadyFinished: false,
        resultId: input.resultId,
        attemptId: uuid(999),
        status: input.status,
      };
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.persistenceFailures, 1);
    assert.equal(result.unprocessed, 2);
    assert.equal(h.sendCalls.length, 1);
  });

  // T17 - Wrong result identifier.

  await test("T17 - Result mismatch stops batch", async () => {
    const h = createHarness(3);

    h.dependencies.finish = async (input) => ({
      success: true,
      alreadyFinished: false,
      resultId: uuid(999),
      attemptId: h.claims[0].attemptId,
      status: input.status,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.persistenceFailures, 1);
    assert.equal(result.unprocessed, 2);
    assert.equal(h.sendCalls.length, 1);
  });

  // T18 - Wrong persisted status.

  await test("T18 - Status mismatch stops batch", async () => {
    const h = createHarness(3);

    h.dependencies.finish = async (input) => ({
      success: true,
      alreadyFinished: false,
      resultId: input.resultId,
      attemptId: h.claims[0].attemptId,
      status: "failed",
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.persistenceFailures, 1);
    assert.equal(result.simulated, 0);
    assert.equal(h.sendCalls.length, 1);
  });

  // T19 - Idempotent finish response.

  await test("T19 - Idempotent finish accepted", async () => {
    const h = createHarness(1);

    h.dependencies.finish = async (input) => ({
      success: true,
      alreadyFinished: true,
      resultId: input.resultId,
      attemptId: h.claims[0].attemptId,
      status: input.status,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.simulated, 1);
    assert.equal(result.persistenceFailures, 0);
    assert.equal(h.sendCalls.length, 1);
  });

  // T20 - Mixed batch outcomes.

  await test("T20 - Mixed outcomes", async () => {
    const h = createHarness(3);

    h.claims[0].recipientName = "";

    h.dependencies.send = async (request) => {
      h.sendCalls.push(request);

      if (
        request.referenceId ===
        h.claims[1].resultId
      ) {
        throw new Error("SERVICE_TIMEOUT");
      }

      return mockSuccess(request);
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.claimed, 3);
    assert.equal(result.processed, 3);
    assert.equal(result.failed, 1);
    assert.equal(result.unknown, 1);
    assert.equal(result.simulated, 1);
    assert.equal(result.persistenceFailures, 0);
    assert.equal(result.unprocessed, 0);

    assert.equal(h.sendCalls.length, 2);
    assert.equal(h.finishCalls.length, 3);
  });

  // T21 - Failure after partial success.

  await test("T21 - Partial persistence failure", async () => {
    const h = createHarness(3);

    const originalFinish =
      h.dependencies.finish;

    h.dependencies.finish = async (input) => {
      if (
        input.resultId ===
        h.claims[1].resultId
      ) {
        throw new Error("DATABASE_TIMEOUT");
      }

      return originalFinish(input);
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.claimed, 3);
    assert.equal(result.processed, 2);
    assert.equal(result.simulated, 1);
    assert.equal(result.persistenceFailures, 1);
    assert.equal(result.unprocessed, 1);

    assert.equal(h.sendCalls.length, 2);
  });

  // T22 - Summary accounting consistency.

  await test("T22 - Summary accounting", async () => {
    const h = createHarness(3);

    h.dependencies.finish = async () => {
      throw new Error("DATABASE_TIMEOUT");
    };

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(
      result.claimed,
      result.processed + result.unprocessed
    );

    assert.equal(
      result.processed,
      result.simulated +
        result.failed +
        result.unknown +
        result.persistenceFailures
    );
  });

  // ==================================================
  // FINAL SUMMARY
  // ==================================================

  console.log(
    "\n=== WORKER FAILURE TEST SUMMARY ===\n"
  );

  console.table({
    total: passed + failed,
    passed,
    failed,
    networkCalls,
    realSmsSent: 0,
  });

  assert.equal(networkCalls, 0);

  if (failed > 0) {
    console.error("SMS WORKER FAILURE: FAILED");

    process.exitCode = 1;
  } else {
    console.log("SMS WORKER FAILURE: PASSED");
  }
}

// ==================================================
// NETWORK ISOLATION
// ==================================================

const originalFetch = globalThis.fetch;

globalThis.fetch = async () => {
  networkCalls++;

  throw new Error("NETWORK_ACCESS_BLOCKED");
};

main()
  .catch(() => {
    console.error(
      "Worker failure test execution failed."
    );

    process.exitCode = 1;
  })
  .finally(() => {
    globalThis.fetch = originalFetch;
  });