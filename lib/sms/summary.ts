import "server-only";

import { createClient } from "../supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SmsGroupStatus =
  | "draft"
  | "drawn"
  | "completed";

export interface SmsGroupSummary {
  groupId: string;
  groupStatus: SmsGroupStatus;

  participants: number;
  totalResults: number;
  totalAttempts: number;

  pending: number;
  processing: number;
  simulated: number;

  accepted: number;
  queued: number;
  sending: number;
  sent: number;
  delivered: number;

  failed: number;
  undelivered: number;
  unknown: number;

  totalFailures: number;

  deliveryRate: number;
  processingRate: number;

  lastUpdate: string | null;
}

export class SmsSummaryError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);

    this.name = "SmsSummaryError";
    this.code = code;
  }
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function readCount(
  value: unknown
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new SmsSummaryError(
      "INVALID_SUMMARY_COUNT"
    );
  }

  return value;
}

function readRate(
  value: unknown
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  ) {
    throw new SmsSummaryError(
      "INVALID_SUMMARY_RATE"
    );
  }

  return value;
}

function readGroupStatus(
  value: unknown
): SmsGroupStatus {
  if (
    value !== "draft" &&
    value !== "drawn" &&
    value !== "completed"
  ) {
    throw new SmsSummaryError(
      "INVALID_GROUP_STATUS"
    );
  }

  return value;
}

function readLastUpdate(
  value: unknown
): string | null {
  if (value === null) {
    return null;
  }

  if (
    typeof value !== "string" ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw new SmsSummaryError(
      "INVALID_SUMMARY_DATE"
    );
  }

  return value;
}

function calculateRate(
  numerator: number,
  denominator: number
): number {
  if (denominator === 0) {
    return 0;
  }

  return (
    Math.round(
      (numerator / denominator) * 10000
    ) / 100
  );
}

export function parseSmsGroupSummary(
  value: unknown,
  expectedGroupId: string
): SmsGroupSummary {
  if (
    !isRecord(value) ||
    value.success !== true
  ) {
    throw new SmsSummaryError(
      "INVALID_SUMMARY_RESPONSE"
    );
  }

  if (
    typeof value.group_id !== "string" ||
    !UUID_PATTERN.test(value.group_id) ||
    value.group_id.toLowerCase() !==
      expectedGroupId.toLowerCase()
  ) {
    throw new SmsSummaryError(
      "SUMMARY_GROUP_MISMATCH"
    );
  }

  const summary: SmsGroupSummary = {
    groupId: value.group_id,

    groupStatus: readGroupStatus(
      value.group_status
    ),

    participants: readCount(
      value.participants
    ),

    totalResults: readCount(
      value.total_results
    ),

    totalAttempts: readCount(
      value.total_attempts
    ),

    pending: readCount(value.pending),

    processing: readCount(
      value.processing
    ),

    simulated: readCount(
      value.simulated
    ),

    accepted: readCount(value.accepted),

    queued: readCount(value.queued),

    sending: readCount(value.sending),

    sent: readCount(value.sent),

    delivered: readCount(
      value.delivered
    ),

    failed: readCount(value.failed),

    undelivered: readCount(
      value.undelivered
    ),

    unknown: readCount(value.unknown),

    totalFailures: readCount(
      value.total_failures
    ),

    deliveryRate: readRate(
      value.delivery_rate
    ),

    processingRate: readRate(
      value.processing_rate
    ),

    lastUpdate: readLastUpdate(
      value.last_update
    ),
  };

  const statusTotal =
    summary.pending +
    summary.processing +
    summary.simulated +
    summary.accepted +
    summary.queued +
    summary.sending +
    summary.sent +
    summary.delivered +
    summary.failed +
    summary.undelivered +
    summary.unknown;

  if (
    !Number.isSafeInteger(statusTotal) ||
    statusTotal !== summary.totalResults
  ) {
    throw new SmsSummaryError(
      "INCONSISTENT_SUMMARY_TOTAL"
    );
  }

  if (
    summary.totalFailures !==
    summary.failed + summary.undelivered
  ) {
    throw new SmsSummaryError(
      "INCONSISTENT_FAILURE_TOTAL"
    );
  }

  if (
    summary.groupStatus === "draft" &&
    summary.totalResults !== 0
  ) {
    throw new SmsSummaryError(
      "INVALID_DRAFT_SUMMARY"
    );
  }

  if (
    summary.groupStatus !== "draft" &&
    summary.totalResults !==
      summary.participants
  ) {
    throw new SmsSummaryError(
      "INCONSISTENT_PARTICIPANT_TOTAL"
    );
  }

  const attemptedResults =
    summary.totalResults - summary.pending;

  if (
    summary.totalAttempts <
    attemptedResults
  ) {
    throw new SmsSummaryError(
      "INCONSISTENT_ATTEMPT_TOTAL"
    );
  }

  const expectedDeliveryRate =
    calculateRate(
      summary.delivered,
      summary.totalResults
    );

  const expectedProcessingRate =
    calculateRate(
      summary.totalResults -
        summary.pending -
        summary.processing,
      summary.totalResults
    );

  if (
    Math.abs(
      summary.deliveryRate -
        expectedDeliveryRate
    ) > 0.000001 ||
    Math.abs(
      summary.processingRate -
        expectedProcessingRate
    ) > 0.000001
  ) {
    throw new SmsSummaryError(
      "INCONSISTENT_SUMMARY_RATE"
    );
  }

  if (
    (summary.totalResults === 0 &&
      summary.lastUpdate !== null) ||
    (summary.totalResults > 0 &&
      summary.lastUpdate === null)
  ) {
    throw new SmsSummaryError(
      "INCONSISTENT_SUMMARY_DATE"
    );
  }

  return summary;
}

export async function getSmsGroupSummary(
  groupId: string
): Promise<SmsGroupSummary> {
  if (
    typeof groupId !== "string" ||
    !UUID_PATTERN.test(groupId)
  ) {
    throw new SmsSummaryError(
      "INVALID_GROUP_ID"
    );
  }

  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new SmsSummaryError(
        "AUTHENTICATION_REQUIRED"
      );
    }

    const { data, error } =
      await supabase.rpc(
        "get_group_sms_summary",
        {
          p_group_id: groupId,
        }
      );

    if (error) {
      throw new SmsSummaryError(
        error.code === "42501"
          ? "GROUP_ACCESS_DENIED"
          : "SMS_SUMMARY_UNAVAILABLE"
      );
    }

    return parseSmsGroupSummary(
      data,
      groupId
    );

  } catch (error) {
    if (error instanceof SmsSummaryError) {
      throw error;
    }

    throw new SmsSummaryError(
      "SMS_SUMMARY_UNAVAILABLE"
    );
  }
}