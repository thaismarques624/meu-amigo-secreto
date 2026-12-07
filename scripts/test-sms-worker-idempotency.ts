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
// TYPES
// ==================================================

type QueueStatus =
  | "pending"
  | "processing"
  | "simulated"
  | "failed"
  | "unknown";

interface QueueRecord {
  claim: ClaimedSms;
  status: QueueStatus;
  attemptCount: number;
  outcome: FinishSmsAttemptInput | null;
}

interface HarnessOptions {
  failFinishAt?: number;
  loseFinishResponseAt?: number;
  failSendAt?: number;
}

// ==================================================
// FIXTURES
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

// ==================================================
// STATEFUL IN-MEMORY DATABASE
// ==================================================

function createHarness(
  count: number,
  options: HarnessOptions = {}
) {
  const records: QueueRecord[] =
    Array.from(
      { length: count },
      (_, index) => ({
        claim: {
          resultId: uuid(index * 10 + 1),
          attemptId: uuid(index * 10 + 2),
          claimToken: uuid(index * 10 + 3),
          attemptNumber: 1,
          mode: "mock",
          recipientPhone: "+5583900000000",
          recipientName: `Maria Teste ${index}`,
          secretFriendName: `Joao Teste ${index}`,
        },
        status: "pending",
        attemptCount: 0,
        outcome: null,
      })
    );

  const sendCalls: SmsRequest[] = [];

  const finishCalls: FinishSmsAttemptInput[] = [];

  const claimHistory: string[][] = [];

  let finishExecutions = 0;

  const dependencies: SmsWorkerDependencies = {
    getConfig: () => ({
      ...MOCK_CONFIG,
    }),

    buildMessage: buildSecretSantaMessage,

    claim: async (
      groupId,
      mode,
      limit = 10
    ) => {
      assert.equal(groupId, GROUP_ID);
      assert.equal(mode, "mock");

      const selected = records
        .filter(
          (record) =>
            record.status === "pending" &&
            record.attemptCount === 0
        )
        .slice(0, limit);

      // Simulate atomic database reservation.
      // No await before all records are reserved.

      for (const record of selected) {
        record.status = "processing";
        record.attemptCount++;
      }

      claimHistory.push(
        selected.map(
          (record) => record.claim.resultId
        )
      );

      return selected.map(
        (record) => ({
          ...record.claim,
        })
      );
    },

    send: async (request): Promise<SmsResult> => {
      sendCalls.push({
        ...request,
      });

      const callNumber = sendCalls.length;

      // Allow concurrent workers to interleave.

      await Promise.resolve();

      if (
        options.failSendAt === callNumber
      ) {
        throw new Error("SERVICE_TIMEOUT");
      }

      return {
        success: true,
        mode: "mock",
        status: "simulated",
        providerId:
          `mock_${uuid(5000 + callNumber)}`,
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
      finishCalls.push({
        ...input,
      });

      finishExecutions++;

      const executionNumber =
        finishExecutions;

      const record = records.find(
        (item) =>
          item.claim.resultId === input.resultId
      );

      if (!record) {
        throw new Error("RESULT_NOT_FOUND");
      }

      if (
        record.claim.claimToken !==
        input.claimToken
      ) {
        throw new Error("INVALID_CLAIM_TOKEN");
      }

      // Exact repeated finalization.

      if (record.outcome) {
        assert.deepEqual(
          record.outcome,
          input
        );

        return {
          success: true,
          alreadyFinished: true,
          resultId: input.resultId,
          attemptId: record.claim.attemptId,
          status: input.status,
        };
      }

      if (
        record.status !== "processing"
      ) {
        throw new Error(
          "INVALID_PROCESSING_STATE"
        );
      }

      // Simulate failure before database commit.

      if (
        options.failFinishAt ===
        executionNumber
      ) {
        throw new Error("DATABASE_TIMEOUT");
      }

      if (
        input.status !== "simulated" &&
        input.status !== "failed" &&
        input.status !== "unknown"
      ) {
        throw new Error("INVALID_MOCK_STATUS");
      }

      record.status = input.status;

      record.outcome = {
        ...input,
      };

      // Simulate a committed transaction
      // whose response was lost.

      if (
        options.loseFinishResponseAt ===
        executionNumber
      ) {
        throw new Error(
          "DATABASE_RESPONSE_LOST"
        );
      }

      return {
        success: true,
        alreadyFinished: false,
        resultId: input.resultId,
        attemptId: record.claim.attemptId,
        status: input.status,
      };
    },

    now: () => Date.now(),
  };

  function recoverProcessing(): number {
    let recovered = 0;

    for (const record of records) {
      if (
        record.status === "processing"
      ) {
        record.status = "unknown";

        record.outcome = {
          resultId: record.claim.resultId,
          claimToken: record.claim.claimToken,
          status: "unknown",
          providerId: null,
          errorCode: "PROCESSING_TIMEOUT",
        };

        recovered++;
      }
    }

    return recovered;
  }

  function assertNoDuplicateSends(): void {
    const references = sendCalls.map(
      (request) => request.referenceId
    );

    assert.equal(
      new Set(references).size,
      references.length
    );
  }

  function assertAttemptCounts(): void {
    for (const record of records) {
      assert.ok(
        record.attemptCount === 0 ||
        record.attemptCount === 1
      );
    }
  }

  return {
    dependencies,
    records,
    sendCalls,
    finishCalls,
    claimHistory,
    recoverProcessing,
    assertNoDuplicateSends,
    assertAttemptCounts,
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
    "\n=== SMS WORKER IDEMPOTENCY TEST SUITE ===\n"
  );

  // T01 - Repeated execution.

  await test("T01 - Repeated execution", async () => {
    const h = createHarness(5);

    const worker = createSmsWorker(
      h.dependencies
    );

    const first = await worker({
      groupId: GROUP_ID,
    });

    const second = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(first.simulated, 5);
    assert.equal(second.claimed, 0);
    assert.equal(second.processed, 0);
    assert.equal(h.sendCalls.length, 5);

    h.assertNoDuplicateSends();
    h.assertAttemptCounts();
  });

  // T02 - Multiple sequential batches.

  await test("T02 - Sequential batches", async () => {
    const h = createHarness(12);

    const worker = createSmsWorker(
      h.dependencies
    );

    const counts: number[] = [];

    for (let i = 0; i < 4; i++) {
      const result = await worker({
        groupId: GROUP_ID,
        batchSize: 5,
      });

      counts.push(result.claimed);
    }

    assert.deepEqual(
      counts,
      [5, 5, 2, 0]
    );

    assert.equal(h.sendCalls.length, 12);

    h.assertNoDuplicateSends();
    h.assertAttemptCounts();
  });

  // T03 - Two concurrent workers.

  await test("T03 - Concurrent workers", async () => {
    const h = createHarness(10);

    const workerA = createSmsWorker(
      h.dependencies
    );

    const workerB = createSmsWorker(
      h.dependencies
    );

    const results = await Promise.all([
      workerA({
        groupId: GROUP_ID,
        batchSize: 5,
      }),

      workerB({
        groupId: GROUP_ID,
        batchSize: 5,
      }),
    ]);

    assert.equal(results[0].simulated, 5);
    assert.equal(results[1].simulated, 5);
    assert.equal(h.sendCalls.length, 10);

    h.assertNoDuplicateSends();
    h.assertAttemptCounts();
  });

  // T04 - More workers than pending records.

  await test("T04 - Excess concurrent workers", async () => {
    const h = createHarness(3);

    const worker = createSmsWorker(
      h.dependencies
    );

    const results = await Promise.all(
      Array.from(
        { length: 5 },
        () => worker({
          groupId: GROUP_ID,
          batchSize: 2,
        })
      )
    );

    assert.equal(
      results.reduce(
        (total, result) =>
          total + result.simulated,
        0
      ),
      3
    );

    assert.equal(h.sendCalls.length, 3);

    h.assertNoDuplicateSends();
    h.assertAttemptCounts();
  });

  // T05 - Concurrent reservation isolation.

  await test("T05 - Reservation isolation", async () => {
    const h = createHarness(20);

    const worker = createSmsWorker(
      h.dependencies
    );

    await Promise.all(
      Array.from(
        { length: 4 },
        () => worker({
          groupId: GROUP_ID,
          batchSize: 5,
        })
      )
    );

    const reservedIds =
      h.claimHistory.flat();

    assert.equal(reservedIds.length, 20);

    assert.equal(
      new Set(reservedIds).size,
      20
    );

    h.assertNoDuplicateSends();
  });

  // T06 - Failed messages are not retried.

  await test("T06 - Failed message not retried", async () => {
    const h = createHarness(3);

    h.records[0].claim.recipientName = "";

    const worker = createSmsWorker(
      h.dependencies
    );

    const first = await worker({
      groupId: GROUP_ID,
    });

    const second = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(first.failed, 1);
    assert.equal(first.simulated, 2);
    assert.equal(second.claimed, 0);
    assert.equal(h.sendCalls.length, 2);

    h.assertAttemptCounts();
  });

  // T07 - Unknown outcomes are not retried.

  await test("T07 - Unknown message not retried", async () => {
    const h = createHarness(3, {
      failSendAt: 1,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const first = await worker({
      groupId: GROUP_ID,
    });

    const second = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(first.unknown, 1);
    assert.equal(first.simulated, 2);
    assert.equal(second.claimed, 0);
    assert.equal(h.sendCalls.length, 3);

    h.assertNoDuplicateSends();
  });

  // T08 - Failure before database commit.

  await test("T08 - Persistence failure not retried", async () => {
    const h = createHarness(3, {
      failFinishAt: 1,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const first = await worker({
      groupId: GROUP_ID,
    });

    const second = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(
      first.persistenceFailures,
      1
    );

    assert.equal(first.unprocessed, 2);
    assert.equal(second.claimed, 0);
    assert.equal(h.sendCalls.length, 1);

    assert.equal(
      h.records.filter(
        (record) =>
          record.status === "processing"
      ).length,
      3
    );

    h.assertNoDuplicateSends();
  });

  // T09 - Lost response after commit.

  await test("T09 - Lost commit response", async () => {
    const h = createHarness(3, {
      loseFinishResponseAt: 1,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const first = await worker({
      groupId: GROUP_ID,
    });

    const second = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(
      first.persistenceFailures,
      1
    );

    assert.equal(
      h.records[0].status,
      "simulated"
    );

    assert.equal(second.claimed, 0);
    assert.equal(h.sendCalls.length, 1);

    h.assertNoDuplicateSends();
  });

  // T10 - Repeated exact finalization.

  await test("T10 - Exact finalization replay", async () => {
    const h = createHarness(1);

    const worker = createSmsWorker(
      h.dependencies
    );

    await worker({
      groupId: GROUP_ID,
    });

    const original = h.finishCalls[0];

    const replay =
      await h.dependencies.finish(original);

    assert.equal(
      replay.alreadyFinished,
      true
    );

    assert.equal(
      replay.status,
      "simulated"
    );

    assert.equal(h.sendCalls.length, 1);

    h.assertAttemptCounts();
  });

  // T11 - Conflicting finalization.

  await test("T11 - Conflicting replay rejected", async () => {
    const h = createHarness(1);

    const worker = createSmsWorker(
      h.dependencies
    );

    await worker({
      groupId: GROUP_ID,
    });

    await assert.rejects(
      () => h.dependencies.finish({
        ...h.finishCalls[0],
        status: "failed",
      })
    );

    assert.equal(
      h.records[0].status,
      "simulated"
    );

    assert.equal(h.sendCalls.length, 1);
  });

  // T12 - Invalid reservation token.

  await test("T12 - Invalid token rejected", async () => {
    const h = createHarness(1);

    const worker = createSmsWorker(
      h.dependencies
    );

    await worker({
      groupId: GROUP_ID,
    });

    await assert.rejects(
      () => h.dependencies.finish({
        ...h.finishCalls[0],
        claimToken: uuid(999),
      }),
      {
        message: "INVALID_CLAIM_TOKEN",
      }
    );

    assert.equal(h.sendCalls.length, 1);
  });

  // T13 - Recovered records remain terminal.

  await test("T13 - Recovery does not requeue", async () => {
    const h = createHarness(3, {
      failFinishAt: 1,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    await worker({
      groupId: GROUP_ID,
    });

    const recovered =
      h.recoverProcessing();

    assert.equal(recovered, 3);

    const next = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(next.claimed, 0);

    assert.ok(
      h.records.every(
        (record) =>
          record.status === "unknown"
      )
    );

    assert.equal(h.sendCalls.length, 1);

    h.assertAttemptCounts();
  });

  // T14 - Late finalization after recovery.

  await test("T14 - Late finalization rejected", async () => {
    const h = createHarness(1, {
      failFinishAt: 1,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    await worker({
      groupId: GROUP_ID,
    });

    h.recoverProcessing();

    await assert.rejects(
      () => h.dependencies.finish(
        h.finishCalls[0]
      )
    );

    assert.equal(
      h.records[0].status,
      "unknown"
    );

    assert.equal(h.sendCalls.length, 1);
  });

  // T15 - Pending records remain available.

  await test("T15 - Remaining pending records", async () => {
    const h = createHarness(8, {
      failFinishAt: 1,
    });

    const worker = createSmsWorker(
      h.dependencies
    );

    const first = await worker({
      groupId: GROUP_ID,
      batchSize: 5,
    });

    assert.equal(
      first.persistenceFailures,
      1
    );

    const second = await worker({
      groupId: GROUP_ID,
      batchSize: 5,
    });

    assert.equal(second.claimed, 3);
    assert.equal(second.simulated, 3);
    assert.equal(h.sendCalls.length, 4);

    h.assertNoDuplicateSends();
    h.assertAttemptCounts();
  });

  // T16 - Full queue stress simulation.

  await test("T16 - Concurrent stress simulation", async () => {
    const h = createHarness(100);

    const worker = createSmsWorker(
      h.dependencies
    );

    const results = await Promise.all(
      Array.from(
        { length: 20 },
        () => worker({
          groupId: GROUP_ID,
          batchSize: 5,
        })
      )
    );

    assert.equal(
      results.reduce(
        (total, result) =>
          total + result.simulated,
        0
      ),
      100
    );

    assert.equal(h.sendCalls.length, 100);
    assert.equal(h.finishCalls.length, 100);

    assert.ok(
      h.records.every(
        (record) =>
          record.status === "simulated" &&
          record.attemptCount === 1
      )
    );

    const final = await worker({
      groupId: GROUP_ID,
    });

    assert.equal(final.claimed, 0);

    h.assertNoDuplicateSends();
    h.assertAttemptCounts();
  });

  // ==================================================
  // FINAL SUMMARY
  // ==================================================

  console.log(
    "\n=== WORKER IDEMPOTENCY TEST SUMMARY ===\n"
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
    console.error(
      "SMS WORKER IDEMPOTENCY: FAILED"
    );

    process.exitCode = 1;
  } else {
    console.log(
      "SMS WORKER IDEMPOTENCY: PASSED"
    );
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
      "Idempotency test execution failed."
    );

    process.exitCode = 1;
  })
  .finally(() => {
    globalThis.fetch = originalFetch;
  });