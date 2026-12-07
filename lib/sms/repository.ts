import "server-only";

import { createAdminClient } from "../supabase/admin";
import { isValidPhone } from "./config";
import type { SmsStatus } from "./types";

// ==================================================
// TYPES
// ==================================================

export type SmsDispatchMode =
  "mock" | "production";

export type SmsAttemptStatus = Exclude<
  SmsStatus,
  never
>;

export interface ClaimedSms {
  resultId: string;
  attemptId: string;
  claimToken: string;
  attemptNumber: number;
  mode: SmsDispatchMode;
  recipientPhone: string;
  recipientName: string;
  secretFriendName: string;
}

export interface FinishSmsAttemptInput {
  resultId: string;
  claimToken: string;
  status: SmsAttemptStatus;
  providerId: string | null;
  errorCode: string | null;
}

export interface FinishSmsAttemptResult {
  success: true;
  alreadyFinished: boolean;
  resultId: string;
  attemptId: string;
  status: SmsAttemptStatus;
}

export interface RecoverStaleSmsResult {
  success: true;
  recoveredCount: number;
  timeoutMinutes: number;
  cutoff: string;
  executedAt: string;
}

// ==================================================
// CONSTANTS
// ==================================================

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_STATUSES = new Set<string>([
  "simulated",
  "accepted",
  "queued",
  "sending",
  "sent",
  "delivered",
  "undelivered",
  "failed",
  "unknown",
]);

const SAFE_DATABASE_CODES = new Set([
  "22023",
  "42501",
  "23505",
  "23514",
  "40001",
  "40P01",
  "55P03",
  "57014",
  "P0001",
]);

// ==================================================
// ERROR HANDLING
// ==================================================

export class SmsRepositoryError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);

    this.name = "SmsRepositoryError";
    this.code = code;
  }
}

function databaseError(
  operation: string,
  error: { code?: string }
): never {
  const code =
    error.code &&
    SAFE_DATABASE_CODES.has(error.code)
      ? error.code
      : "UNKNOWN";

  throw new SmsRepositoryError(
    `${operation}_${code}`
  );
}

// ==================================================
// VALIDATION HELPERS
// ==================================================

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isUuid(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
  );
}

function isNonEmptyString(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0
  );
}

function isPositiveInteger(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

function isNonNegativeInteger(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function isValidDate(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    Number.isFinite(Date.parse(value))
  );
}

function isDispatchMode(
  value: unknown
): value is SmsDispatchMode {
  return (
    value === "mock" ||
    value === "production"
  );
}

function isAttemptStatus(
  value: unknown
): value is SmsAttemptStatus {
  return (
    typeof value === "string" &&
    VALID_STATUSES.has(value)
  );
}

// ==================================================
// CLAIM RESPONSE VALIDATION
// ==================================================

export function parseClaimedSms(
  value: unknown
): ClaimedSms {
  if (!isRecord(value)) {
    throw new SmsRepositoryError(
      "INVALID_CLAIM_RESPONSE"
    );
  }

  if (
    !isUuid(value.result_id) ||
    !isUuid(value.attempt_id) ||
    !isUuid(value.claim_token) ||
    !isPositiveInteger(value.attempt_number) ||
    !isDispatchMode(value.operation_mode) ||
    !isNonEmptyString(value.recipient_phone) ||
    !isValidPhone(value.recipient_phone) ||
    !isNonEmptyString(value.recipient_name) ||
    !isNonEmptyString(value.secret_friend_name)
  ) {
    throw new SmsRepositoryError(
      "INVALID_CLAIM_RESPONSE"
    );
  }

  return {
    resultId: value.result_id,
    attemptId: value.attempt_id,
    claimToken: value.claim_token,
    attemptNumber: value.attempt_number,
    mode: value.operation_mode,
    recipientPhone: value.recipient_phone,
    recipientName: value.recipient_name,
    secretFriendName: value.secret_friend_name,
  };
}

export function parseClaimedBatch(
  value: unknown,
  expectedMode: SmsDispatchMode,
  limit: number
): ClaimedSms[] {
  if (
    !Array.isArray(value) ||
    value.length > limit
  ) {
    throw new SmsRepositoryError(
      "INVALID_CLAIM_BATCH"
    );
  }

  const batch = value.map(parseClaimedSms);

  const resultIds = new Set<string>();
  const attemptIds = new Set<string>();
  const claimTokens = new Set<string>();

  for (const item of batch) {
    if (item.mode !== expectedMode) {
      throw new SmsRepositoryError(
        "CLAIM_MODE_MISMATCH"
      );
    }

    if (
      resultIds.has(item.resultId) ||
      attemptIds.has(item.attemptId) ||
      claimTokens.has(item.claimToken)
    ) {
      throw new SmsRepositoryError(
        "DUPLICATE_CLAIM_RESPONSE"
      );
    }

    resultIds.add(item.resultId);
    attemptIds.add(item.attemptId);
    claimTokens.add(item.claimToken);
  }

  return batch;
}

// ==================================================
// FINISH RESPONSE VALIDATION
// ==================================================

export function parseFinishResponse(
  value: unknown,
  expectedResultId: string,
  expectedStatus: SmsAttemptStatus
): FinishSmsAttemptResult {
  if (
    !isRecord(value) ||
    value.success !== true ||
    typeof value.already_finished !== "boolean" ||
    !isUuid(value.result_id) ||
    !isUuid(value.attempt_id) ||
    !isAttemptStatus(value.status)
  ) {
    throw new SmsRepositoryError(
      "INVALID_FINISH_RESPONSE"
    );
  }

  if (
    value.result_id !== expectedResultId ||
    value.status !== expectedStatus
  ) {
    throw new SmsRepositoryError(
      "FINISH_RESPONSE_MISMATCH"
    );
  }

  return {
    success: true,
    alreadyFinished: value.already_finished,
    resultId: value.result_id,
    attemptId: value.attempt_id,
    status: value.status,
  };
}

// ==================================================
// RECOVERY RESPONSE VALIDATION
// ==================================================

export function parseRecoveryResponse(
  value: unknown,
  expectedTimeout: number,
  limit: number
): RecoverStaleSmsResult {
  if (
    !isRecord(value) ||
    value.success !== true ||
    !isNonNegativeInteger(value.recovered_count) ||
    !isPositiveInteger(value.timeout_minutes) ||
    !isValidDate(value.cutoff) ||
    !isValidDate(value.executed_at)
  ) {
    throw new SmsRepositoryError(
      "INVALID_RECOVERY_RESPONSE"
    );
  }

  if (
    value.timeout_minutes !== expectedTimeout ||
    value.recovered_count > limit ||
    Date.parse(value.cutoff) >
      Date.parse(value.executed_at)
  ) {
    throw new SmsRepositoryError(
      "RECOVERY_RESPONSE_MISMATCH"
    );
  }

  return {
    success: true,
    recoveredCount: value.recovered_count,
    timeoutMinutes: value.timeout_minutes,
    cutoff: value.cutoff,
    executedAt: value.executed_at,
  };
}

// ==================================================
// CLAIM SMS BATCH
// ==================================================

export async function claimSmsBatch(
  groupId: string,
  mode: SmsDispatchMode,
  limit = 10
): Promise<ClaimedSms[]> {
  if (!isUuid(groupId)) {
    throw new SmsRepositoryError(
      "INVALID_GROUP_ID"
    );
  }

  if (!isDispatchMode(mode)) {
    throw new SmsRepositoryError(
      "INVALID_DISPATCH_MODE"
    );
  }

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 20
  ) {
    throw new SmsRepositoryError(
      "INVALID_BATCH_LIMIT"
    );
  }

  const supabase = createAdminClient();

  const { data, error } = await supabase.rpc(
    "claim_sms_batch",
    {
      p_group_id: groupId,
      p_mode: mode,
      p_limit: limit,
    }
  );

  if (error) {
    databaseError("CLAIM_SMS", error);
  }

  return parseClaimedBatch(
    data,
    mode,
    limit
  );
}

// ==================================================
// FINISH SMS ATTEMPT
// ==================================================

export async function finishSmsAttempt(
  input: FinishSmsAttemptInput
): Promise<FinishSmsAttemptResult> {
  if (
    !isUuid(input.resultId) ||
    !isUuid(input.claimToken)
  ) {
    throw new SmsRepositoryError(
      "INVALID_PROCESSING_IDENTIFIERS"
    );
  }

  if (!isAttemptStatus(input.status)) {
    throw new SmsRepositoryError(
      "INVALID_SMS_STATUS"
    );
  }

  if (
    input.providerId !== null &&
    (
      typeof input.providerId !== "string" ||
      !/^(mock_[0-9a-f-]{36}|SM[0-9a-f]{32})$/i.test(
        input.providerId
      )
    )
  ) {
    throw new SmsRepositoryError(
      "INVALID_PROVIDER_ID"
    );
  }

  if (
    input.errorCode !== null &&
    (
      typeof input.errorCode !== "string" ||
      !/^[A-Z0-9_-]{1,100}$/i.test(
        input.errorCode
      )
    )
  ) {
    throw new SmsRepositoryError(
      "INVALID_SMS_ERROR_CODE"
    );
  }

  const supabase = createAdminClient();

  const { data, error } = await supabase.rpc(
    "finish_sms_attempt",
    {
      p_result_id: input.resultId,
      p_claim_token: input.claimToken,
      p_status: input.status,
      p_provider_id: input.providerId,
      p_error_code: input.errorCode,
    }
  );

  if (error) {
    databaseError("FINISH_SMS", error);
  }

  return parseFinishResponse(
    data,
    input.resultId,
    input.status
  );
}

// ==================================================
// RECOVER STALE SMS
// ==================================================

export async function recoverStaleSms(
  timeoutMinutes = 15,
  limit = 100
): Promise<RecoverStaleSmsResult> {
  if (
    !Number.isSafeInteger(timeoutMinutes) ||
    timeoutMinutes < 5 ||
    timeoutMinutes > 1440
  ) {
    throw new SmsRepositoryError(
      "INVALID_RECOVERY_TIMEOUT"
    );
  }

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 500
  ) {
    throw new SmsRepositoryError(
      "INVALID_RECOVERY_LIMIT"
    );
  }

  const supabase = createAdminClient();

  const { data, error } = await supabase.rpc(
    "recover_stale_sms",
    {
      p_timeout_minutes: timeoutMinutes,
      p_limit: limit,
    }
  );

  if (error) {
    databaseError("RECOVER_SMS", error);
  }

  return parseRecoveryResponse(
    data,
    timeoutMinutes,
    limit
  );
}