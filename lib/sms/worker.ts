 import "server-only";

import {
  defaultSmsWorkerDependencies,
} from "./worker-dependencies";

import type {
  SmsWorkerDependencies,
} from "./worker-dependencies";

import type {
  ClaimedSms,
  FinishSmsAttemptInput,
} from "./repository";

// ==================================================
// TYPES
// ==================================================

export interface SmsWorkerInput {
  groupId: string;
  batchSize?: number;
}

export interface SmsWorkerResult {
  mode: "mock";
  claimed: number;
  processed: number;
  simulated: number;
  failed: number;
  unknown: number;
  persistenceFailures: number;
  unprocessed: number;
  estimatedSegments: number;
  durationMs: number;
}

type ProcessingStatus =
  | "simulated"
  | "failed"
  | "unknown";

interface ProcessingResult {
  status: ProcessingStatus;
  persisted: boolean;
  estimatedSegments: number;
}

// ==================================================
// CONSTANTS
// ==================================================

const DEFAULT_BATCH_SIZE = 5;
const MAX_BATCH_SIZE = 20;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MOCK_PROVIDER_PATTERN =
  /^mock_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SAFE_MESSAGE_ERRORS = new Set([
  "INVALID_SMS_PARTICIPANT_NAME",
  "UNSUPPORTED_SMS_CHARACTER",
]);

// ==================================================
// ERROR HANDLING
// ==================================================

export class SmsWorkerError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);

    this.name = "SmsWorkerError";
    this.code = code;
  }
}

function getSafeMessageError(
  error: unknown
): string {
  if (
    error instanceof Error &&
    SAFE_MESSAGE_ERRORS.has(error.message)
  ) {
    return error.message;
  }

  return "MESSAGE_GENERATION_FAILED";
}

function sanitizeErrorCode(
  value: string | null
): string {
  if (
    value &&
    /^[A-Z0-9_-]{1,100}$/i.test(value)
  ) {
    return value;
  }

  return "SMS_PROCESSING_FAILED";
}

// ==================================================
// INPUT VALIDATION
// ==================================================

function validateWorkerInput(
  input: SmsWorkerInput
): number {
  if (
    typeof input.groupId !== "string" ||
    !UUID_PATTERN.test(input.groupId)
  ) {
    throw new SmsWorkerError(
      "INVALID_GROUP_ID"
    );
  }

  const batchSize =
    input.batchSize ?? DEFAULT_BATCH_SIZE;

  if (
    !Number.isSafeInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > MAX_BATCH_SIZE
  ) {
    throw new SmsWorkerError(
      "INVALID_BATCH_SIZE"
    );
  }

  return batchSize;
}

// ==================================================
// BATCH VALIDATION
// ==================================================

function validateClaimedBatch(
  claims: ClaimedSms[],
  batchSize: number
): void {
  if (
    !Array.isArray(claims) ||
    claims.length > batchSize
  ) {
    throw new SmsWorkerError(
      "INVALID_WORKER_BATCH"
    );
  }

  const resultIds = new Set<string>();
  const attemptIds = new Set<string>();
  const claimTokens = new Set<string>();

  for (const claim of claims) {
    if (
      !claim ||
      !UUID_PATTERN.test(claim.resultId) ||
      !UUID_PATTERN.test(claim.attemptId) ||
      !UUID_PATTERN.test(claim.claimToken) ||
      claim.attemptNumber !== 1 ||
      claim.mode !== "mock"
    ) {
      throw new SmsWorkerError(
        "INVALID_WORKER_CLAIM"
      );
    }

    if (
      resultIds.has(claim.resultId) ||
      attemptIds.has(claim.attemptId) ||
      claimTokens.has(claim.claimToken)
    ) {
      throw new SmsWorkerError(
        "DUPLICATE_WORKER_CLAIM"
      );
    }

    resultIds.add(claim.resultId);
    attemptIds.add(claim.attemptId);
    claimTokens.add(claim.claimToken);
  }
}

// ==================================================
// SAFE FINALIZATION
// ==================================================

async function persistOutcome(
  dependencies: SmsWorkerDependencies,
  claim: ClaimedSms,
  status: ProcessingStatus,
  providerId: string | null,
  errorCode: string | null
): Promise<boolean> {
  const input: FinishSmsAttemptInput = {
    resultId: claim.resultId,
    claimToken: claim.claimToken,
    status,
    providerId,
    errorCode,
  };

  try {
    const result =
      await dependencies.finish(input);

    return (
      result.success === true &&
      result.resultId === claim.resultId &&
      result.attemptId === claim.attemptId &&
      result.status === status
    );
  } catch {
    return false;
  }
}

// ==================================================
// PROCESS INDIVIDUAL MESSAGE
// ==================================================

async function processClaim(
  dependencies: SmsWorkerDependencies,
  claim: ClaimedSms
): Promise<ProcessingResult> {
  let estimatedSegments = 0;

  let body: string;

  // ------------------------------------------------
  // Build message.
  // ------------------------------------------------

  try {
    const message =
      dependencies.buildMessage({
        recipientName: claim.recipientName,
        secretFriendName:
          claim.secretFriendName,
      });

    body = message.body;

    estimatedSegments = message.segments;
  } catch (error) {
    const persisted = await persistOutcome(
      dependencies,
      claim,
      "failed",
      null,
      getSafeMessageError(error)
    );

    return {
      status: "failed",
      persisted,
      estimatedSegments,
    };
  }

  // ------------------------------------------------
  // Process message.
  // ------------------------------------------------

  let status: ProcessingStatus = "unknown";

  let providerId: string | null = null;

  let errorCode: string | null = null;

  try {
    const config = dependencies.getConfig();

    if (config.mode !== "mock") {
      throw new SmsWorkerError(
        "WORKER_MODE_CHANGED"
      );
    }

    const result = await dependencies.send({
      to: claim.recipientPhone,
      body,
      referenceId: claim.resultId,
    });

    const validMockResult =
      result.mode === "mock" &&
      result.simulated === true &&
      result.referenceId === claim.resultId;

    if (!validMockResult) {
      status = "unknown";
      errorCode = "INVALID_MOCK_RESPONSE";
    } else if (
      result.success === true &&
      result.status === "simulated" &&
      typeof result.providerId === "string" &&
      MOCK_PROVIDER_PATTERN.test(
        result.providerId
      )
    ) {
      status = "simulated";
      providerId = result.providerId;
    } else if (
      result.success === false &&
      result.status === "failed" &&
      result.providerId === null
    ) {
      status = "failed";

      errorCode = sanitizeErrorCode(
        result.errorCode
      );
    } else {
      status = "unknown";
      errorCode = "UNEXPECTED_SMS_RESULT";
    }
  } catch {
    status = "unknown";
    providerId = null;
    errorCode = "SMS_EXECUTION_UNKNOWN";
  }

  // ------------------------------------------------
  // Persist final outcome.
  // ------------------------------------------------

  const persisted = await persistOutcome(
    dependencies,
    claim,
    status,
    providerId,
    errorCode
  );

  return {
    status,
    persisted,
    estimatedSegments,
  };
}

// ==================================================
// WORKER FACTORY
// ==================================================

export function createSmsWorker(
  dependencies: SmsWorkerDependencies
) {
  const deps = Object.freeze({
    ...dependencies,
  });

  return async function execute(
    input: SmsWorkerInput
  ): Promise<SmsWorkerResult> {
    const startedAt = deps.now();

    const batchSize =
      validateWorkerInput(input);

    const config = deps.getConfig();

    if (config.mode !== "mock") {
      throw new SmsWorkerError(
        "WORKER_REQUIRES_MOCK_MODE"
      );
    }

    const claims = await deps.claim(
      input.groupId,
      "mock",
      batchSize
    );

    validateClaimedBatch(
      claims,
      batchSize
    );

    const summary: SmsWorkerResult = {
      mode: "mock",
      claimed: claims.length,
      processed: 0,
      simulated: 0,
      failed: 0,
      unknown: 0,
      persistenceFailures: 0,
      unprocessed: claims.length,
      estimatedSegments: 0,
      durationMs: 0,
    };

    for (const claim of claims) {
      const result = await processClaim(
        deps,
        claim
      );

      summary.processed++;

      summary.unprocessed--;

      summary.estimatedSegments +=
        result.estimatedSegments;

      if (!result.persisted) {
        summary.persistenceFailures++;

        break;
      }

      switch (result.status) {
        case "simulated":
          summary.simulated++;
          break;

        case "failed":
          summary.failed++;
          break;

        case "unknown":
          summary.unknown++;
          break;
      }
    }

    summary.durationMs = Math.max(
      0,
      deps.now() - startedAt
    );

    return summary;
  };
}

// ==================================================
// DEFAULT WORKER
// ==================================================

const defaultWorker = createSmsWorker(
  defaultSmsWorkerDependencies
);

export async function runSmsWorker(
  input: SmsWorkerInput
): Promise<SmsWorkerResult> {
  return defaultWorker(input);
}