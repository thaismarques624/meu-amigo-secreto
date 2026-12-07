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
  SmsMode,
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

function makeClaim(index: number): ClaimedSms {
  return {
    resultId: uuid(index * 10 + 1),
    attemptId: uuid(index * 10 + 2),
    claimToken: uuid(index * 10 + 3),
    attemptNumber: 1,
    mode: "mock",
    recipientPhone: "+5583900000000",
    recipientName: `Maria Teste ${index}`,
    secretFriendName: `Joao Teste ${index}`,
  };
}

function makeClaims(count: number): ClaimedSms[] {
  return Array.from(
    { length: count },
    (_, index) => makeClaim(index + 1)
  );
}

// ==================================================
// IN-MEMORY TEST HARNESS
// ==================================================

function createHarness(
  claims: ClaimedSms[] = [],
  mode: SmsMode = "mock"
) {
  const claimCalls: {
    groupId: string;
    mode: string;
    limit: number;
  }[] = [];

  const sendCalls: SmsRequest[] = [];

  const finishCalls: FinishSmsAttemptInput[] = [];

  const events: string[] = [];

  let clock = 1000;

  const dependencies: SmsWorkerDependencies = {
    getConfig: () => ({
      ...MOCK_CONFIG,
      mode,
    }),

    buildMessage: buildSecretSantaMessage,

    claim: async (
      groupId,
      dispatchMode,
      limit = 10
    ) => {
      claimCalls.push({
        groupId,
        mode: dispatchMode,
        limit,
      });

      events.push("claim");

      return claims;
    },

    send: async (request) => {
      sendCalls.push(request);

      events.push(
        `send:${request.referenceId}`
      );

      return {
        success: true,
        mode: "mock",
        status: "simulated",
        providerId:
          `mock_${uuid(5000 + sendCalls.length)}`,
        referenceId: request.referenceId,
        simulated: true,
        segments: 1,
        errorCode: null,
        errorMessage: null,
        createdAt:
          "2026-12-02T12:00:00.000Z",
      };
    },

    finish: async (input) => {
      finishCalls.push(input);

      events.push(
        `finish:${input.resultId}`
      );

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

    now: () => {
      const current = clock;

      clock += 100;

      return current;
    },
  };

  return {
    dependencies,
    claimCalls,
    sendCalls,
    finishCalls,
    events,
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

async function expectWorkerError(
  execute: () => Promise<unknown>,
  code: string
): Promise<void> {
  await assert.rejects(execute, {
    name: "SmsWorkerError",
    message: code,
  });
}

// ==================================================
// TEST SUITE
// ==================================================

async function main(): Promise<void> {
  console.log(
    "\n=== SMS WORKER BATCH TEST SUITE ===\n"
  );

  // T01 - Empty batch.

  await test("T01 - Empty batch", async () => {
    const h = createHarness();

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(result.claimed, 0);
    assert.equal(result.processed, 0);
    assert.equal(result.simulated, 0);
    assert.equal(result.unprocessed, 0);

    assert.equal(h.claimCalls.length, 1);
    assert.equal(h.sendCalls.length, 0);
    assert.equal(h.finishCalls.length, 0);
  });

  // T02 - Default batch size.

  await test("T02 - Default batch size", async () => {
    const h = createHarness(makeClaims(5));

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.deepEqual(h.claimCalls[0], {
      groupId: GROUP_ID,
      mode: "mock",
      limit: 5,
    });

    assert.equal(result.claimed, 5);
    assert.equal(result.processed, 5);
    assert.equal(result.simulated, 5);
    assert.equal(result.failed, 0);
    assert.equal(result.unknown, 0);
    assert.equal(result.persistenceFailures, 0);
    assert.equal(result.unprocessed, 0);

    assert.equal(h.sendCalls.length, 5);
    assert.equal(h.finishCalls.length, 5);
  });

  // T03 - Minimum batch.

  await test("T03 - Minimum batch", async () => {
    const h = createHarness(makeClaims(1));

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
      batchSize: 1,
    });

    assert.equal(h.claimCalls[0].limit, 1);
    assert.equal(result.simulated, 1);
  });

  // T04 - Maximum batch.

  await test("T04 - Maximum batch", async () => {
    const h = createHarness(makeClaims(20));

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
      batchSize: 20,
    });

    assert.equal(h.claimCalls[0].limit, 20);
    assert.equal(result.simulated, 20);
    assert.equal(result.unprocessed, 0);

    assert.equal(h.sendCalls.length, 20);
    assert.equal(h.finishCalls.length, 20);
  });

  // T05 - Invalid batch limits.

  await test("T05 - Invalid batch limits", async () => {
    const h = createHarness();

    const worker = createSmsWorker(
      h.dependencies
    );

    for (const batchSize of [
      0,
      -1,
      21,
      1.5,
      NaN,
      Infinity,
    ]) {
      await expectWorkerError(
        () =>
          worker({
            groupId: GROUP_ID,
            batchSize,
          }),
        "INVALID_BATCH_SIZE"
      );
    }

    assert.equal(h.claimCalls.length, 0);
    assert.equal(h.sendCalls.length, 0);
  });

  // T06 - Invalid group.

  await test("T06 - Invalid group ID", async () => {
    const h = createHarness();

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () =>
        worker({
          groupId: "invalid",
        }),
      "INVALID_GROUP_ID"
    );

    assert.equal(h.claimCalls.length, 0);
  });

  // T07 - Trial mode.

  await test("T07 - Trial mode blocked", async () => {
    const h = createHarness(
      makeClaims(1),
      "trial"
    );

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () => worker({ groupId: GROUP_ID }),
      "WORKER_REQUIRES_MOCK_MODE"
    );

    assert.equal(h.claimCalls.length, 0);
    assert.equal(h.sendCalls.length, 0);
  });

  // T08 - Production mode.

  await test("T08 - Production blocked", async () => {
    const h = createHarness(
      makeClaims(1),
      "production"
    );

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () => worker({ groupId: GROUP_ID }),
      "WORKER_REQUIRES_MOCK_MODE"
    );

    assert.equal(h.claimCalls.length, 0);
    assert.equal(h.sendCalls.length, 0);
  });

  // T09 - Oversized returned batch.

  await test("T09 - Oversized batch rejected", async () => {
    const h = createHarness(makeClaims(6));

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () =>
        worker({
          groupId: GROUP_ID,
          batchSize: 5,
        }),
      "INVALID_WORKER_BATCH"
    );

    assert.equal(h.sendCalls.length, 0);
    assert.equal(h.finishCalls.length, 0);
  });

  // T10 - Duplicate result.

  await test("T10 - Duplicate result rejected", async () => {
    const claims = makeClaims(2);

    claims[1].resultId =
      claims[0].resultId;

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () => worker({ groupId: GROUP_ID }),
      "DUPLICATE_WORKER_CLAIM"
    );

    assert.equal(h.sendCalls.length, 0);
  });

  // T11 - Duplicate attempt.

  await test("T11 - Duplicate attempt rejected", async () => {
    const claims = makeClaims(2);

    claims[1].attemptId =
      claims[0].attemptId;

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () => worker({ groupId: GROUP_ID }),
      "DUPLICATE_WORKER_CLAIM"
    );

    assert.equal(h.sendCalls.length, 0);
  });

  // T12 - Duplicate token.

  await test("T12 - Duplicate token rejected", async () => {
    const claims = makeClaims(2);

    claims[1].claimToken =
      claims[0].claimToken;

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () => worker({ groupId: GROUP_ID }),
      "DUPLICATE_WORKER_CLAIM"
    );

    assert.equal(h.sendCalls.length, 0);
  });

  // T13 - Claim mode mismatch.

  await test("T13 - Claim mode mismatch", async () => {
    const claims = makeClaims(1);

    claims[0].mode = "production";

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () => worker({ groupId: GROUP_ID }),
      "INVALID_WORKER_CLAIM"
    );

    assert.equal(h.sendCalls.length, 0);
  });

  // T14 - Unexpected attempt number.

  await test("T14 - Invalid attempt number", async () => {
    const claims = makeClaims(1);

    claims[0].attemptNumber = 2;

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    await expectWorkerError(
      () => worker({ groupId: GROUP_ID }),
      "INVALID_WORKER_CLAIM"
    );

    assert.equal(h.sendCalls.length, 0);
  });

  // T15 - Sequential processing.

  await test("T15 - Sequential processing", async () => {
    const claims = makeClaims(3);

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    await worker({
      groupId: GROUP_ID,
    });

    assert.deepEqual(h.events, [
      "claim",

      `send:${claims[0].resultId}`,
      `finish:${claims[0].resultId}`,

      `send:${claims[1].resultId}`,
      `finish:${claims[1].resultId}`,

      `send:${claims[2].resultId}`,
      `finish:${claims[2].resultId}`,
    ]);
  });

  // T16 - Personalized message.

  await test("T16 - Personalized message", async () => {
    const claims = makeClaims(3);

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    await worker({
      groupId: GROUP_ID,
    });

    for (let i = 0; i < claims.length; i++) {
      const request = h.sendCalls[i];

      const claim = claims[i];

      const expected =
        buildSecretSantaMessage({
          recipientName: claim.recipientName,
          secretFriendName:
            claim.secretFriendName,
        });

      assert.equal(
        request.to,
        claim.recipientPhone
      );

      assert.equal(
        request.referenceId,
        claim.resultId
      );

      assert.equal(
        request.body,
        expected.body
      );
    }
  });

  // T17 - Segment accounting.

  await test("T17 - Segment accounting", async () => {
    const claims = makeClaims(3);

    claims[1].secretFriendName =
      "A".repeat(100);

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(
      result.estimatedSegments,
      4
    );

    assert.equal(result.simulated, 3);
  });

  // T18 - No sensitive data in summary.

  await test("T18 - Summary privacy", async () => {
    const claims = makeClaims(1);

    const h = createHarness(claims);

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    const serialized =
      JSON.stringify(result);

    const claim = claims[0];

    for (const sensitive of [
      claim.recipientPhone,
      claim.recipientName,
      claim.secretFriendName,
      claim.resultId,
      claim.attemptId,
      claim.claimToken,
    ]) {
      assert.ok(
        !serialized.includes(sensitive)
      );
    }

    assert.deepEqual(
      Object.keys(result).sort(),
      [
        "mode",
        "claimed",
        "processed",
        "simulated",
        "failed",
        "unknown",
        "persistenceFailures",
        "unprocessed",
        "estimatedSegments",
        "durationMs",
      ].sort()
    );
  });

  // T19 - Execution duration.

  await test("T19 - Execution duration", async () => {
    const h = createHarness(makeClaims(1));

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(
      result.durationMs,
      100
    );
  });

  // T20 - Partial batch.

  await test("T20 - Partial batch accepted", async () => {
    const h = createHarness(makeClaims(3));

    const worker = createSmsWorker(
      h.dependencies
    );

    const result = await worker({
      groupId: GROUP_ID,
      batchSize: 5,
    });

    assert.equal(result.claimed, 3);
    assert.equal(result.processed, 3);
    assert.equal(result.simulated, 3);
    assert.equal(result.unprocessed, 0);

    assert.equal(h.claimCalls.length, 1);
    assert.equal(h.sendCalls.length, 3);
    assert.equal(h.finishCalls.length, 3);
  });

  // ==================================================
  // FINAL SUMMARY
  // ==================================================

  console.log(
    "\n=== WORKER BATCH TEST SUMMARY ===\n"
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
    console.error("SMS WORKER BATCH: FAILED");

    process.exitCode = 1;
  } else {
    console.log("SMS WORKER BATCH: PASSED");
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
      "Worker test execution failed."
    );

    process.exitCode = 1;
  })
  .finally(() => {
    globalThis.fetch = originalFetch;
  });