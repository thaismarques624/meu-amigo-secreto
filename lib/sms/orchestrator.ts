import "server-only";

import { getSmsConfig } from "./config";
import { getSmsGroupSummary } from "./summary";
import { runSmsWorker } from "./worker";

export type SmsOrchestrationStatus =
  | "completed"
  | "partial"
  | "no_pending"
  | "interrupted";

export interface SmsOrchestrationResult {
  groupId: string;
  mode: "mock";
  status: SmsOrchestrationStatus;

  batches: number;
  claimed: number;
  processed: number;

  simulated: number;
  failed: number;
  unknown: number;

  persistenceFailures: number;
  pending: number;
  processing: number;

  durationMs: number;
}

export interface SmsOrchestratorDependencies {
  getConfig: typeof getSmsConfig;
  getSummary: typeof getSmsGroupSummary;
  runWorker: typeof runSmsWorker;
  now: () => number;
}

const BATCH_SIZE = 5;
const MAX_BATCHES = 4;
const MAX_DURATION_MS = 8000;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class SmsOrchestratorError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);

    this.name = "SmsOrchestratorError";
    this.code = code;
  }
}

const defaultDependencies:
  Readonly<SmsOrchestratorDependencies> =
    Object.freeze({
      getConfig: getSmsConfig,
      getSummary: getSmsGroupSummary,
      runWorker: runSmsWorker,
      now: () => Date.now(),
    });

export function createSmsOrchestrator(
  dependencies: SmsOrchestratorDependencies
) {
  const deps = Object.freeze({
    ...dependencies,
  });

  return async function execute(
    groupId: string
  ): Promise<SmsOrchestrationResult> {
    const startedAt = deps.now();

    // 1. Validate group identifier.

    if (
      typeof groupId !== "string" ||
      !UUID_PATTERN.test(groupId)
    ) {
      throw new SmsOrchestratorError(
        "INVALID_GROUP_ID"
      );
    }

    // 2. Authorize the authenticated group owner.

    const initialSummary =
      await deps.getSummary(groupId);

    if (
      initialSummary.groupId.toLowerCase() !==
      groupId.toLowerCase()
    ) {
      throw new SmsOrchestratorError(
        "GROUP_ACCESS_DENIED"
      );
    }

    if (
      initialSummary.groupStatus !== "drawn"
    ) {
      throw new SmsOrchestratorError(
        "GROUP_NOT_READY"
      );
    }

    // 3. Ensure that real SMS remains disabled.

    const config = deps.getConfig();

    if (
      config.mode !== "mock" ||
      config.productionEnabled
    ) {
      throw new SmsOrchestratorError(
        "ORCHESTRATOR_REQUIRES_MOCK_MODE"
      );
    }

    // 4. Initialize aggregated execution result.

    const result: SmsOrchestrationResult = {
      groupId,
      mode: "mock",
      status: "partial",

      batches: 0,
      claimed: 0,
      processed: 0,

      simulated: 0,
      failed: 0,
      unknown: 0,

      persistenceFailures: 0,

      pending: initialSummary.pending,
      processing: initialSummary.processing,

      durationMs: 0,
    };

    function finish(
      status: SmsOrchestrationStatus
    ): SmsOrchestrationResult {
      result.status = status;

      result.durationMs = Math.max(
        0,
        deps.now() - startedAt
      );

      return result;
    }

    // 5. Avoid unnecessary worker executions.

    if (initialSummary.pending === 0) {
      return finish(
        initialSummary.processing === 0
          ? "no_pending"
          : "partial"
      );
    }

    // 6. Process bounded batches.

    let interrupted = false;

    for (
      let index = 0;
      index < MAX_BATCHES;
      index++
    ) {
      const elapsed =
        deps.now() - startedAt;

      if (elapsed >= MAX_DURATION_MS) {
        break;
      }

      if (result.pending === 0) {
        break;
      }

      try {
        const currentConfig =
          deps.getConfig();

        if (
          currentConfig.mode !== "mock" ||
          currentConfig.productionEnabled
        ) {
          interrupted = true;
          break;
        }

        const batch =
          await deps.runWorker({
            groupId,
            batchSize: BATCH_SIZE,
          });

        result.batches++;

        result.claimed += batch.claimed;
        result.processed += batch.processed;

        result.simulated += batch.simulated;
        result.failed += batch.failed;
        result.unknown += batch.unknown;

        result.persistenceFailures +=
          batch.persistenceFailures;

        // Stop immediately if persistence fails.

        if (
          batch.persistenceFailures > 0 ||
          batch.unprocessed > 0
        ) {
          interrupted = true;
          break;
        }

        // Another worker may have claimed
        // the remaining messages.

        if (batch.claimed === 0) {
          break;
        }

        // Refresh the authoritative queue state.

        const currentSummary =
          await deps.getSummary(groupId);

        if (
          currentSummary.groupId.toLowerCase() !==
            groupId.toLowerCase() ||
          currentSummary.groupStatus !== "drawn"
        ) {
          interrupted = true;
          break;
        }

        result.pending =
          currentSummary.pending;

        result.processing =
          currentSummary.processing;

      } catch {
        interrupted = true;
        break;
      }
    }

    // 7. Refresh final database state.

    try {
      const finalSummary =
        await deps.getSummary(groupId);

      if (
        finalSummary.groupId.toLowerCase() !==
        groupId.toLowerCase()
      ) {
        return finish("interrupted");
      }

      result.pending = finalSummary.pending;
      result.processing = finalSummary.processing;

    } catch {
      return finish("interrupted");
    }

    // 8. Determine final orchestration status.

    if (interrupted) {
      return finish("interrupted");
    }

    if (
      result.pending === 0 &&
      result.processing === 0
    ) {
      return finish("completed");
    }

    return finish("partial");
  };
}

const defaultOrchestrator =
  createSmsOrchestrator(
    defaultDependencies
  );

export async function runSmsOrchestrator(
  groupId: string
): Promise<SmsOrchestrationResult> {
  return defaultOrchestrator(groupId);
}