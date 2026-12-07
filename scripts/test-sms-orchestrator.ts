import assert from "node:assert/strict";

import {
  createSmsOrchestrator,
} from "../lib/sms/orchestrator";

import type {
  SmsOrchestratorDependencies,
} from "../lib/sms/orchestrator";

import type {
  SmsGroupSummary,
} from "../lib/sms/summary";

import type {
  SmsWorkerResult,
} from "../lib/sms/worker";

import type {
  SmsConfig,
} from "../lib/sms/types";

const GROUP_ID =
  "80004000-0000-4000-8000-000000000001";

const OTHER_GROUP_ID =
  "80004000-0000-4000-8000-000000000002";

function createHarness(total = 3) {
  let pending = total;
  let simulated = 0;
  let processing = 0;
  let attempts = 0;
  let workerCalls = 0;
  let summaryCalls = 0;
  let clock = 0;

  const config: SmsConfig = {
    mode: "mock",
    accountSid: null,
    authToken: null,
    from: null,
    testPhone: null,
    trialTemplate: "sms_event_notifications",
    productionEnabled: false,
    testMode: true,
  };

  const summaryOverrides:
    Partial<SmsGroupSummary> = {};

  const dependencies:
    SmsOrchestratorDependencies = {

    getConfig: () => ({ ...config }),

    now: () => clock,

    getSummary: async () => {
      summaryCalls++;

      return {
        groupId: GROUP_ID,
        groupStatus: "drawn",

        participants: total,
        totalResults: total,
        totalAttempts: attempts,

        pending,
        processing,
        simulated,

        accepted: 0,
        queued: 0,
        sending: 0,
        sent: 0,
        delivered: 0,

        failed: 0,
        undelivered: 0,
        unknown: 0,
        totalFailures: 0,

        deliveryRate: 0,

        processingRate:
          total === 0
            ? 0
            : Math.round(
                ((total - pending - processing)
                  / total) * 10000
              ) / 100,

        lastUpdate:
          "2026-12-06T20:00:00.000Z",

        ...summaryOverrides,
      };
    },

    runWorker: async (input) => {
      workerCalls++;

      assert.equal(input.groupId, GROUP_ID);
      assert.equal(input.batchSize, 5);

      const claimed = Math.min(
        pending,
        input.batchSize ?? 5
      );

      pending -= claimed;
      simulated += claimed;
      attempts += claimed;

      clock += 100;

      const result: SmsWorkerResult = {
        mode: "mock",

        claimed,
        processed: claimed,
        simulated: claimed,

        failed: 0,
        unknown: 0,

        persistenceFailures: 0,
        unprocessed: 0,

        estimatedSegments: claimed,
        durationMs: 100,
      };

      return result;
    },
  };

  return {
    dependencies,
    config,
    summaryOverrides,

    execute: () =>
      createSmsOrchestrator(dependencies)(
        GROUP_ID
      ),

    getWorkerCalls: () => workerCalls,
    getSummaryCalls: () => summaryCalls,

    setClock: (value: number) => {
      clock = value;
    },

    setProcessing: (value: number) => {
      processing = value;
    },
  };
}

let passed = 0;
let failed = 0;

async function test(
  name: string,
  execute: () => Promise<void>
) {
  try {
    await execute();

    passed++;
    console.log(`PASS | ${name}`);

  } catch (error) {
    failed++;

    console.error(`FAIL | ${name}`);

    if (error instanceof Error) {
      console.error(error.message);
    }
  }
}

async function main() {

  await test(
    "T01 - Complete three messages",
    async () => {
      const h = createHarness(3);

      const result = await h.execute();

      assert.equal(result.status, "completed");
      assert.equal(result.simulated, 3);
      assert.equal(result.pending, 0);
      assert.equal(result.batches, 1);
    }
  );

  await test(
    "T02 - Process multiple batches",
    async () => {
      const h = createHarness(12);

      const result = await h.execute();

      assert.equal(result.status, "completed");
      assert.equal(result.simulated, 12);
      assert.equal(result.batches, 3);
    }
  );

  await test(
    "T03 - Respect maximum batch limit",
    async () => {
      const h = createHarness(25);

      const result = await h.execute();

      assert.equal(result.status, "partial");
      assert.equal(result.simulated, 20);
      assert.equal(result.pending, 5);
      assert.equal(result.batches, 4);
    }
  );

  await test(
    "T04 - Resume remaining messages",
    async () => {
      const h = createHarness(25);

      await h.execute();

      const result = await h.execute();

      assert.equal(result.status, "completed");
      assert.equal(result.simulated, 5);
      assert.equal(result.pending, 0);
    }
  );

  await test(
    "T05 - Do not repeat completed messages",
    async () => {
      const h = createHarness(3);

      await h.execute();

      const result = await h.execute();

      assert.equal(result.status, "no_pending");
      assert.equal(result.claimed, 0);
      assert.equal(h.getWorkerCalls(), 1);
    }
  );

  await test(
    "T06 - Reject invalid group identifier",
    async () => {
      const h = createHarness();

      const execute =
        createSmsOrchestrator(h.dependencies);

      await assert.rejects(
        () => execute("invalid"),
        /INVALID_GROUP_ID/
      );

      assert.equal(h.getSummaryCalls(), 0);
      assert.equal(h.getWorkerCalls(), 0);
    }
  );

  await test(
    "T07 - Reject unauthorized group",
    async () => {
      const h = createHarness();

      h.dependencies.getSummary = async () => {
        throw new Error("GROUP_ACCESS_DENIED");
      };

      await assert.rejects(
        h.execute,
        /GROUP_ACCESS_DENIED/
      );

      assert.equal(h.getWorkerCalls(), 0);
    }
  );

  await test(
    "T08 - Reject mismatched group",
    async () => {
      const h = createHarness();

      h.summaryOverrides.groupId =
        OTHER_GROUP_ID;

      await assert.rejects(
        h.execute,
        /GROUP_ACCESS_DENIED/
      );

      assert.equal(h.getWorkerCalls(), 0);
    }
  );

  await test(
    "T09 - Reject draft group",
    async () => {
      const h = createHarness();

      h.summaryOverrides.groupStatus =
        "draft";

      await assert.rejects(
        h.execute,
        /GROUP_NOT_READY/
      );

      assert.equal(h.getWorkerCalls(), 0);
    }
  );

  await test(
    "T10 - Reject production mode",
    async () => {
      const h = createHarness();

      h.config.mode = "production";

      await assert.rejects(
        h.execute,
        /ORCHESTRATOR_REQUIRES_MOCK_MODE/
      );

      assert.equal(h.getWorkerCalls(), 0);
    }
  );

  await test(
    "T11 - Reject trial mode",
    async () => {
      const h = createHarness();

      h.config.mode = "trial";

      await assert.rejects(
        h.execute,
        /ORCHESTRATOR_REQUIRES_MOCK_MODE/
      );

      assert.equal(h.getWorkerCalls(), 0);
    }
  );

  await test(
    "T12 - Reject enabled production flag",
    async () => {
      const h = createHarness();

      h.config.productionEnabled = true;

      await assert.rejects(
        h.execute,
        /ORCHESTRATOR_REQUIRES_MOCK_MODE/
      );

      assert.equal(h.getWorkerCalls(), 0);
    }
  );

  await test(
    "T13 - Stop on persistence failure",
    async () => {
      const h = createHarness(12);

      const original =
        h.dependencies.runWorker;

      h.dependencies.runWorker =
        async (input) => {
          const batch = await original(input);

          return {
            ...batch,
            persistenceFailures: 1,
            simulated: batch.simulated - 1,
          };
        };

      const result = await h.execute();

      assert.equal(result.status, "interrupted");
      assert.equal(result.persistenceFailures, 1);
      assert.equal(h.getWorkerCalls(), 1);
    }
  );

  await test(
    "T14 - Stop on worker exception",
    async () => {
      const h = createHarness();

      h.dependencies.runWorker = async () => {
        throw new Error("WORKER_FAILURE");
      };

      const result = await h.execute();

      assert.equal(result.status, "interrupted");
    }
  );

  await test(
    "T15 - Respect execution time budget",
    async () => {
      const h = createHarness(12);

      const original =
        h.dependencies.runWorker;

      h.dependencies.runWorker =
        async (input) => {
          const result = await original(input);

          h.setClock(9000);

          return result;
        };

      const result = await h.execute();

      assert.equal(result.status, "partial");
      assert.equal(result.batches, 1);
      assert.equal(result.pending, 7);
    }
  );

  await test(
    "T16 - Avoid claiming active messages",
    async () => {
      const h = createHarness(3);

      h.summaryOverrides.pending = 0;
      h.setProcessing(3);

      const result = await h.execute();

      assert.equal(result.status, "partial");
      assert.equal(result.processing, 3);
      assert.equal(h.getWorkerCalls(), 0);
    }
  );

  await test(
    "T17 - Stop if final summary fails",
    async () => {
      const h = createHarness();

      const original =
        h.dependencies.getSummary;

      let calls = 0;

      h.dependencies.getSummary =
        async (groupId) => {
          calls++;

          if (calls >= 3) {
            throw new Error(
              "SUMMARY_UNAVAILABLE"
            );
          }

          return original(groupId);
        };

      const result = await h.execute();

      assert.equal(result.status, "interrupted");
    }
  );

  await test(
    "T18 - Stop if configuration changes",
    async () => {
      const h = createHarness(12);

      const original =
        h.dependencies.runWorker;

      h.dependencies.runWorker =
        async (input) => {
          const result = await original(input);

          h.config.mode = "production";

          return result;
        };

      const result = await h.execute();

      assert.equal(result.status, "interrupted");
      assert.equal(h.getWorkerCalls(), 1);
    }
  );

  console.log(
    "\n=== SMS ORCHESTRATOR TEST RESULTS ==="
  );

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
    console.log(
      "\nSMS ORCHESTRATOR TESTS PASSED"
    );
  }
}

main().catch(() => {
  console.error("TEST EXECUTION FAILED");
  process.exitCode = 1;
});