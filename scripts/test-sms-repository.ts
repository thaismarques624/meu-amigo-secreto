import assert from "node:assert/strict";

import {
  parseClaimedSms,
  parseClaimedBatch,
  parseFinishResponse,
  parseRecoveryResponse,
  claimSmsBatch,
  finishSmsAttempt,
  recoverStaleSms,
  SmsRepositoryError,
} from "../lib/sms/repository";

import type {
  SmsDispatchMode,
  SmsAttemptStatus,
} from "../lib/sms/repository";

// ==================================================
// SYNTHETIC FIXTURES
// ==================================================

function uuid(number: number): string {
  return (
    "00000000-0000-4000-8000-" +
    String(number).padStart(12, "0")
  );
}

const RESULT_ID = uuid(1);
const ATTEMPT_ID = uuid(2);
const CLAIM_TOKEN = uuid(3);
const GROUP_ID = uuid(4);

const BASE_CLAIM = {
  result_id: RESULT_ID,
  attempt_id: ATTEMPT_ID,
  claim_token: CLAIM_TOKEN,
  attempt_number: 1,
  operation_mode: "mock",
  recipient_phone: "+5583900000000",
  recipient_name: "Maria Teste",
  secret_friend_name: "Joao Teste",
};

const SECOND_CLAIM = {
  ...BASE_CLAIM,
  result_id: uuid(11),
  attempt_id: uuid(12),
  claim_token: uuid(13),
};

const BASE_FINISH = {
  success: true,
  already_finished: false,
  result_id: RESULT_ID,
  attempt_id: ATTEMPT_ID,
  status: "simulated",
};

const BASE_RECOVERY = {
  success: true,
  recovered_count: 3,
  timeout_minutes: 15,
  cutoff: "2026-12-02T12:00:00.000Z",
  executed_at: "2026-12-02T12:15:00.000Z",
};

const BASE_FINISH_INPUT = {
  resultId: RESULT_ID,
  claimToken: CLAIM_TOKEN,
  status: "simulated" as const,
  providerId: `mock_${uuid(20)}`,
  errorCode: null,
};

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

function expectError(
  execute: () => unknown,
  code: string
): void {
  assert.throws(execute, {
    name: "SmsRepositoryError",
    message: code,
  });
}

async function expectRejection(
  execute: () => Promise<unknown>,
  code: string
): Promise<void> {
  await assert.rejects(execute, {
    name: "SmsRepositoryError",
    message: code,
  });
}

// ==================================================
// TEST SUITE
// ==================================================

async function main(): Promise<void> {
  console.log(
    "\n=== SMS REPOSITORY TEST SUITE ===\n"
  );

  // ------------------------------------------------
  // CLAIM RESPONSE
  // ------------------------------------------------

  await test("T01 - Valid claim", () => {
    const result = parseClaimedSms(BASE_CLAIM);

    assert.equal(result.resultId, RESULT_ID);
    assert.equal(result.attemptId, ATTEMPT_ID);
    assert.equal(result.claimToken, CLAIM_TOKEN);
    assert.equal(result.attemptNumber, 1);
    assert.equal(result.mode, "mock");
  });

  await test("T02 - Camel case mapping", () => {
    const result = parseClaimedSms(BASE_CLAIM);

    assert.deepEqual(result, {
      resultId: RESULT_ID,
      attemptId: ATTEMPT_ID,
      claimToken: CLAIM_TOKEN,
      attemptNumber: 1,
      mode: "mock",
      recipientPhone: "+5583900000000",
      recipientName: "Maria Teste",
      secretFriendName: "Joao Teste",
    });
  });

  await test("T03 - Null claim rejected", () => {
    expectError(
      () => parseClaimedSms(null),
      "INVALID_CLAIM_RESPONSE"
    );
  });

  await test("T04 - Invalid UUID rejected", () => {
    expectError(
      () =>
        parseClaimedSms({
          ...BASE_CLAIM,
          result_id: "invalid",
        }),
      "INVALID_CLAIM_RESPONSE"
    );
  });

  await test("T05 - Invalid token rejected", () => {
    expectError(
      () =>
        parseClaimedSms({
          ...BASE_CLAIM,
          claim_token: null,
        }),
      "INVALID_CLAIM_RESPONSE"
    );
  });

  await test("T06 - Invalid attempt number", () => {
    for (const value of [0, -1, 1.5, "1"]) {
      expectError(
        () =>
          parseClaimedSms({
            ...BASE_CLAIM,
            attempt_number: value,
          }),
        "INVALID_CLAIM_RESPONSE"
      );
    }
  });

  await test("T07 - Trial claim rejected", () => {
    expectError(
      () =>
        parseClaimedSms({
          ...BASE_CLAIM,
          operation_mode: "trial",
        }),
      "INVALID_CLAIM_RESPONSE"
    );
  });

  await test("T08 - Invalid phone rejected", () => {
    expectError(
      () =>
        parseClaimedSms({
          ...BASE_CLAIM,
          recipient_phone: "123",
        }),
      "INVALID_CLAIM_RESPONSE"
    );
  });

  await test("T09 - Empty recipient rejected", () => {
    expectError(
      () =>
        parseClaimedSms({
          ...BASE_CLAIM,
          recipient_name: " ",
        }),
      "INVALID_CLAIM_RESPONSE"
    );
  });

  await test("T10 - Empty secret friend rejected", () => {
    expectError(
      () =>
        parseClaimedSms({
          ...BASE_CLAIM,
          secret_friend_name: "",
        }),
      "INVALID_CLAIM_RESPONSE"
    );
  });

  // ------------------------------------------------
  // CLAIM BATCH
  // ------------------------------------------------

  await test("T11 - Empty batch accepted", () => {
    assert.deepEqual(
      parseClaimedBatch([], "mock", 10),
      []
    );
  });

  await test("T12 - Valid batch", () => {
    const batch = parseClaimedBatch(
      [BASE_CLAIM, SECOND_CLAIM],
      "mock",
      2
    );

    assert.equal(batch.length, 2);

    assert.notEqual(
      batch[0].resultId,
      batch[1].resultId
    );
  });

  await test("T13 - Oversized batch rejected", () => {
    expectError(
      () =>
        parseClaimedBatch(
          [BASE_CLAIM, SECOND_CLAIM],
          "mock",
          1
        ),
      "INVALID_CLAIM_BATCH"
    );
  });

  await test("T14 - Batch mode mismatch", () => {
    expectError(
      () =>
        parseClaimedBatch(
          [BASE_CLAIM],
          "production",
          10
        ),
      "CLAIM_MODE_MISMATCH"
    );
  });

  await test("T15 - Duplicate result rejected", () => {
    expectError(
      () =>
        parseClaimedBatch(
          [
            BASE_CLAIM,
            {
              ...SECOND_CLAIM,
              result_id: RESULT_ID,
            },
          ],
          "mock",
          10
        ),
      "DUPLICATE_CLAIM_RESPONSE"
    );
  });

  await test("T16 - Duplicate attempt rejected", () => {
    expectError(
      () =>
        parseClaimedBatch(
          [
            BASE_CLAIM,
            {
              ...SECOND_CLAIM,
              attempt_id: ATTEMPT_ID,
            },
          ],
          "mock",
          10
        ),
      "DUPLICATE_CLAIM_RESPONSE"
    );
  });

  await test("T17 - Duplicate token rejected", () => {
    expectError(
      () =>
        parseClaimedBatch(
          [
            BASE_CLAIM,
            {
              ...SECOND_CLAIM,
              claim_token: CLAIM_TOKEN,
            },
          ],
          "mock",
          10
        ),
      "DUPLICATE_CLAIM_RESPONSE"
    );
  });

  // ------------------------------------------------
  // FINISH RESPONSE
  // ------------------------------------------------

  await test("T18 - Valid finish response", () => {
    const result = parseFinishResponse(
      BASE_FINISH,
      RESULT_ID,
      "simulated"
    );

    assert.equal(result.success, true);
    assert.equal(result.alreadyFinished, false);
    assert.equal(result.resultId, RESULT_ID);
    assert.equal(result.attemptId, ATTEMPT_ID);
    assert.equal(result.status, "simulated");
  });

  await test("T19 - Idempotent finish response", () => {
    const result = parseFinishResponse(
      {
        ...BASE_FINISH,
        already_finished: true,
      },
      RESULT_ID,
      "simulated"
    );

    assert.equal(result.alreadyFinished, true);
  });

  await test("T20 - Unsuccessful finish rejected", () => {
    expectError(
      () =>
        parseFinishResponse(
          {
            ...BASE_FINISH,
            success: false,
          },
          RESULT_ID,
          "simulated"
        ),
      "INVALID_FINISH_RESPONSE"
    );
  });

  await test("T21 - Finish status mismatch", () => {
    expectError(
      () =>
        parseFinishResponse(
          {
            ...BASE_FINISH,
            status: "failed",
          },
          RESULT_ID,
          "simulated"
        ),
      "FINISH_RESPONSE_MISMATCH"
    );
  });

  await test("T22 - Finish result mismatch", () => {
    expectError(
      () =>
        parseFinishResponse(
          {
            ...BASE_FINISH,
            result_id: uuid(99),
          },
          RESULT_ID,
          "simulated"
        ),
      "FINISH_RESPONSE_MISMATCH"
    );
  });

  // ------------------------------------------------
  // RECOVERY RESPONSE
  // ------------------------------------------------

  await test("T23 - Valid recovery response", () => {
    const result = parseRecoveryResponse(
      BASE_RECOVERY,
      15,
      100
    );

    assert.equal(result.success, true);
    assert.equal(result.recoveredCount, 3);
    assert.equal(result.timeoutMinutes, 15);

    assert.equal(
      result.cutoff,
      BASE_RECOVERY.cutoff
    );

    assert.equal(
      result.executedAt,
      BASE_RECOVERY.executed_at
    );
  });

  await test("T24 - Empty recovery accepted", () => {
    const result = parseRecoveryResponse(
      {
        ...BASE_RECOVERY,
        recovered_count: 0,
      },
      15,
      100
    );

    assert.equal(result.recoveredCount, 0);
  });

  await test("T25 - Negative recovery count", () => {
    expectError(
      () =>
        parseRecoveryResponse(
          {
            ...BASE_RECOVERY,
            recovered_count: -1,
          },
          15,
          100
        ),
      "INVALID_RECOVERY_RESPONSE"
    );
  });

  await test("T26 - Recovery exceeds limit", () => {
    expectError(
      () =>
        parseRecoveryResponse(
          {
            ...BASE_RECOVERY,
            recovered_count: 101,
          },
          15,
          100
        ),
      "RECOVERY_RESPONSE_MISMATCH"
    );
  });

  await test("T27 - Recovery timeout mismatch", () => {
    expectError(
      () =>
        parseRecoveryResponse(
          {
            ...BASE_RECOVERY,
            timeout_minutes: 30,
          },
          15,
          100
        ),
      "RECOVERY_RESPONSE_MISMATCH"
    );
  });

  await test("T28 - Invalid recovery date", () => {
    expectError(
      () =>
        parseRecoveryResponse(
          {
            ...BASE_RECOVERY,
            cutoff: "invalid-date",
          },
          15,
          100
        ),
      "INVALID_RECOVERY_RESPONSE"
    );
  });

  await test("T29 - Inconsistent recovery cutoff", () => {
    expectError(
      () =>
        parseRecoveryResponse(
          {
            ...BASE_RECOVERY,
            cutoff: "2026-12-02T13:00:00.000Z",
          },
          15,
          100
        ),
      "RECOVERY_RESPONSE_MISMATCH"
    );
  });

  // ------------------------------------------------
  // RPC INPUT VALIDATION
  // ------------------------------------------------

  await test("T30 - Invalid group ID", async () => {
    await expectRejection(
      () => claimSmsBatch("invalid", "mock", 10),
      "INVALID_GROUP_ID"
    );
  });

  await test("T31 - Invalid dispatch mode", async () => {
    await expectRejection(
      () =>
        claimSmsBatch(
          GROUP_ID,
          "trial" as SmsDispatchMode,
          10
        ),
      "INVALID_DISPATCH_MODE"
    );
  });

  await test("T32 - Invalid batch limits", async () => {
    for (const limit of [0, -1, 21, 1.5]) {
      await expectRejection(
        () => claimSmsBatch(GROUP_ID, "mock", limit),
        "INVALID_BATCH_LIMIT"
      );
    }
  });

  await test("T33 - Invalid processing IDs", async () => {
    await expectRejection(
      () =>
        finishSmsAttempt({
          ...BASE_FINISH_INPUT,
          claimToken: "invalid",
        }),
      "INVALID_PROCESSING_IDENTIFIERS"
    );
  });

  await test("T34 - Invalid attempt status", async () => {
    await expectRejection(
      () =>
        finishSmsAttempt({
          ...BASE_FINISH_INPUT,
          status: "pending" as SmsAttemptStatus,
        }),
      "INVALID_SMS_STATUS"
    );
  });

  await test("T35 - Invalid provider ID", async () => {
    await expectRejection(
      () =>
        finishSmsAttempt({
          ...BASE_FINISH_INPUT,
          providerId: "invalid-provider",
        }),
      "INVALID_PROVIDER_ID"
    );
  });

  await test("T36 - Invalid error code", async () => {
    await expectRejection(
      () =>
        finishSmsAttempt({
          ...BASE_FINISH_INPUT,
          errorCode: "Sensitive message with spaces",
        }),
      "INVALID_SMS_ERROR_CODE"
    );
  });

  await test("T37 - Invalid recovery parameters", async () => {
    for (const timeout of [0, 4, 1441, 5.5]) {
      await expectRejection(
        () => recoverStaleSms(timeout, 100),
        "INVALID_RECOVERY_TIMEOUT"
      );
    }

    for (const limit of [0, -1, 501, 1.5]) {
      await expectRejection(
        () => recoverStaleSms(15, limit),
        "INVALID_RECOVERY_LIMIT"
      );
    }
  });

  // ------------------------------------------------
  // FINAL SUMMARY
  // ------------------------------------------------

  console.log("\n=== REPOSITORY TEST SUMMARY ===\n");

  console.table({
    total: passed + failed,
    passed,
    failed,
    networkCalls,
    realSmsSent: 0,
  });

  assert.equal(
    networkCalls,
    0,
    "Unexpected network request"
  );

  assert.equal(
    new SmsRepositoryError("TEST").code,
    "TEST"
  );

  if (failed > 0) {
    console.error("SMS REPOSITORY: FAILED");

    process.exitCode = 1;
  } else {
    console.log("SMS REPOSITORY: PASSED");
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
    console.error("Repository test execution failed.");

    process.exitCode = 1;
  })
  .finally(() => {
    globalThis.fetch = originalFetch;
  });