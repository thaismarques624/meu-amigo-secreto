import assert from "node:assert/strict";
import { createAdminClient } from "../lib/supabase/admin";

const INVALID_UUID =
  "00000000-0000-0000-0000-000000000000";

let passed = 0;
let failed = 0;

async function runTest(
  name: string,
  test: () => Promise<void>
) {
  try {
    await test();

    passed++;

    console.log(`[PASS] ${name}`);
  } catch {
    failed++;

    console.error(`[FAIL] ${name}`);
  }
}

function assertPermissionDenied(
  error: { code: string } | null
) {
  assert.ok(
    error,
    "Expected permission denied"
  );

  assert.equal(
    error.code,
    "42501",
    "Unexpected database error code"
  );
}

function assertValidationError(
  error: {
    code: string;
    message: string;
  } | null,
  expectedMessage: string
) {
  assert.ok(
    error,
    "Expected validation error"
  );

  assert.equal(
    error.code,
    "22023"
  );

  assert.equal(
    error.message,
    expectedMessage
  );
}

async function main() {
  console.log(
    "\n=== SUPABASE ADMIN CLIENT TESTS ===\n"
  );

  // Safety checks.

  assert.equal(
    process.env.SMS_MODE,
    "mock"
  );

  assert.equal(
    process.env.SMS_PRODUCTION_ENABLED,
    "false"
  );

  const supabase = createAdminClient();

  // T01 - Client configuration.

  await runTest(
    "T01 - Admin client configuration",
    async () => {
      assert.ok(supabase);

      assert.ok(
        process.env.SUPABASE_SECRET_KEY
      );

      assert.notEqual(
        process.env.SUPABASE_SECRET_KEY,
        process.env
          .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      );
    }
  );

  // T02 - Connection and RPC access.
  //
  // Invalid mode is rejected before any reservation.

  await runTest(
    "T02 - Supabase API connection",
    async () => {
      const { error } = await supabase.rpc(
        "claim_sms_batch",
        {
          p_group_id: INVALID_UUID,
          p_mode: "invalid",
          p_limit: 1,
        }
      );

      assertValidationError(
        error,
        "invalid_dispatch_mode"
      );
    }
  );

  // T03 - Claim RPC permission.
  //
  // Invalid batch size prevents database changes.

  await runTest(
    "T03 - Claim SMS RPC permission",
    async () => {
      const { error } = await supabase.rpc(
        "claim_sms_batch",
        {
          p_group_id: INVALID_UUID,
          p_mode: "mock",
          p_limit: 0,
        }
      );

      assertValidationError(
        error,
        "invalid_batch_limit"
      );
    }
  );

  // T04 - Finish RPC permission.
  //
  // Invalid status is rejected before updates.

  await runTest(
    "T04 - Finish SMS RPC permission",
    async () => {
      const { error } = await supabase.rpc(
        "finish_sms_attempt",
        {
          p_result_id: INVALID_UUID,
          p_claim_token: INVALID_UUID,
          p_status: "invalid",
          p_provider_id: null,
          p_error_code: null,
        }
      );

      assertValidationError(
        error,
        "invalid_sms_status"
      );
    }
  );

  // T05 - Recovery RPC permission.
  //
  // Invalid timeout prevents recovery operations.

  await runTest(
    "T05 - Recovery RPC permission",
    async () => {
      const { error } = await supabase.rpc(
        "recover_stale_sms",
        {
          p_timeout_minutes: 0,
          p_limit: 1,
        }
      );

      assertValidationError(
        error,
        "invalid_recovery_timeout"
      );
    }
  );

  // T06 - Direct result access must be denied.

  await runTest(
    "T06 - Direct draw result access denied",
    async () => {
      const { error } = await supabase
        .from("draw_results")
        .select("id")
        .limit(1);

      assertPermissionDenied(error);
    }
  );

  // T07 - Direct SMS history access must be denied.

  await runTest(
    "T07 - Direct SMS attempt access denied",
    async () => {
      const { error } = await supabase
        .from("sms_attempts")
        .select("id")
        .limit(1);

      assertPermissionDenied(error);
    }
  );

  // T08 - Organizer summary is restricted
  // to authenticated users.

  await runTest(
    "T08 - Organizer summary RPC denied",
    async () => {
      const { error } = await supabase.rpc(
        "get_group_sms_summary",
        {
          p_group_id: INVALID_UUID,
        }
      );

      assertPermissionDenied(error);
    }
  );

  // T09 - Draw execution is restricted
  // to authenticated users.

  await runTest(
    "T09 - Draw execution RPC denied",
    async () => {
      const { error } = await supabase.rpc(
        "perform_draw",
        {
          p_group_id: INVALID_UUID,
        }
      );

      assertPermissionDenied(error);
    }
  );

  console.log("\n=== TEST SUMMARY ===\n");

  console.table({
    total: passed + failed,
    passed,
    failed,
    smsMode: process.env.SMS_MODE,
    productionEnabled:
      process.env.SMS_PRODUCTION_ENABLED,
  });

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch(() => {
  console.error(
    "Admin client test initialization failed."
  );

  process.exitCode = 1;
});