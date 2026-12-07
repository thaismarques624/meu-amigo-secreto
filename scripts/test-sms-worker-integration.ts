import assert from "node:assert/strict";

import {
  runSmsWorker,
} from "../lib/sms/worker";

import type {
  SmsWorkerResult,
} from "../lib/sms/worker";

import {
  getSmsConfig,
} from "../lib/sms/config";

// ==================================================
// INTEGRATION FIXTURE
// ==================================================

const GROUP_ID =
  "78001304-0000-4000-8000-000000000001";

const BATCH_SIZE = 5;

const EXPECTED_TOTAL = 12;

// ==================================================
// SAFETY GUARDS
// ==================================================

function validateEnvironment(): void {
  const config = getSmsConfig();

  assert.equal(
    config.mode,
    "mock",
    "INTEGRATION_REQUIRES_MOCK_MODE"
  );

  assert.equal(
    config.productionEnabled,
    false,
    "PRODUCTION_MUST_BE_DISABLED"
  );

  assert.equal(
    config.testMode,
    true,
    "TEST_MODE_MUST_BE_ENABLED"
  );

  assert.ok(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    "SUPABASE_URL_NOT_CONFIGURED"
  );

  assert.ok(
    process.env.SUPABASE_SECRET_KEY,
    "SUPABASE_SECRET_NOT_CONFIGURED"
  );
}

// ==================================================
// RESULT VALIDATION
// ==================================================

function validateResult(
  result: SmsWorkerResult,
  expectedCount: number
): void {
  assert.equal(result.mode, "mock");

  assert.equal(
    result.claimed,
    expectedCount
  );

  assert.equal(
    result.processed,
    expectedCount
  );

  assert.equal(
    result.simulated,
    expectedCount
  );

  assert.equal(result.failed, 0);

  assert.equal(result.unknown, 0);

  assert.equal(
    result.persistenceFailures,
    0
  );

  assert.equal(result.unprocessed, 0);

  assert.ok(result.durationMs >= 0);

  if (expectedCount > 0) {
    assert.ok(
      result.estimatedSegments >= expectedCount
    );
  } else {
    assert.equal(
      result.estimatedSegments,
      0
    );
  }
}

// ==================================================
// EXECUTION
// ==================================================

async function main(): Promise<void> {
  console.log(
    "\n=== SMS WORKER INTEGRATION TEST ===\n"
  );

  // T01 - Environment protection

  validateEnvironment();

  console.log(
    "[PASSED] T01 - Safe integration environment"
  );

  const startedAt = Date.now();

  // T02 - Concurrent real workers

  console.log(
    "\nExecuting workers A and B..."
  );

  const [workerA, workerB] =
    await Promise.allSettled([
      runSmsWorker({
        groupId: GROUP_ID,
        batchSize: BATCH_SIZE,
      }),

      runSmsWorker({
        groupId: GROUP_ID,
        batchSize: BATCH_SIZE,
      }),
    ]);

  if (
    workerA.status !== "fulfilled" ||
    workerB.status !== "fulfilled"
  ) {
    throw new Error(
      "CONCURRENT_WORKER_EXECUTION_FAILED"
    );
  }

  validateResult(workerA.value, 5);
  validateResult(workerB.value, 5);

  console.log(
    "[PASSED] T02 - Concurrent workers"
  );

  // T03 - Remaining records

  const workerC = await runSmsWorker({
    groupId: GROUP_ID,
    batchSize: BATCH_SIZE,
  });

  validateResult(workerC, 2);

  console.log(
    "[PASSED] T03 - Remaining records"
  );

  // T04 - Repeated execution

  const workerD = await runSmsWorker({
    groupId: GROUP_ID,
    batchSize: BATCH_SIZE,
  });

  validateResult(workerD, 0);

  console.log(
    "[PASSED] T04 - Empty queue after processing"
  );

  // T05 - Consolidated results

  const results = [
    workerA.value,
    workerB.value,
    workerC,
    workerD,
  ];

  const summary = results.reduce(
    (total, result) => ({
      claimed:
        total.claimed + result.claimed,

      processed:
        total.processed + result.processed,

      simulated:
        total.simulated + result.simulated,

      failed:
        total.failed + result.failed,

      unknown:
        total.unknown + result.unknown,

      persistenceFailures:
        total.persistenceFailures +
        result.persistenceFailures,

      unprocessed:
        total.unprocessed +
        result.unprocessed,

      estimatedSegments:
        total.estimatedSegments +
        result.estimatedSegments,
    }),
    {
      claimed: 0,
      processed: 0,
      simulated: 0,
      failed: 0,
      unknown: 0,
      persistenceFailures: 0,
      unprocessed: 0,
      estimatedSegments: 0,
    }
  );

  assert.equal(
    summary.claimed,
    EXPECTED_TOTAL
  );

  assert.equal(
    summary.processed,
    EXPECTED_TOTAL
  );

  assert.equal(
    summary.simulated,
    EXPECTED_TOTAL
  );

  assert.equal(summary.failed, 0);
  assert.equal(summary.unknown, 0);
  assert.equal(summary.persistenceFailures, 0);
  assert.equal(summary.unprocessed, 0);

  console.log(
    "[PASSED] T05 - Consolidated accounting"
  );

  // ==================================================
  // SAFE OUTPUT
  // ==================================================

  console.log(
    "\n=== WORKER EXECUTION RESULTS ===\n"
  );

  console.table({
    workerA: workerA.value,
    workerB: workerB.value,
    workerC,
    workerD,
  });

  console.log(
    "\n=== INTEGRATION SUMMARY ===\n"
  );

  console.table({
    testsPassed: 5,
    ...summary,
    durationMs: Date.now() - startedAt,
  });

  console.log(
    "SMS WORKER INTEGRATION: PASSED"
  );
}

// ==================================================
// ERROR HANDLING
// ==================================================

main().catch(() => {
  console.error(
    "SMS WORKER INTEGRATION: FAILED"
  );

  console.error(
    "Do not rerun before database audit."
  );

  process.exitCode = 1;
});