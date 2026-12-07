import "server-only";

import {
  getSmsConfig,
  isValidPhone,
} from "../config";

import {
  resolveSmsProvider,
} from "./selection";

import type {
  SmsRequest,
  SmsResult,
  SmsStatus,
} from "../types";

import type {
  SmsProvider,
} from "./provider";

const API_URL =
  "https://api.textbee.dev/api/v1/gateway/send-sms";

const TIMEOUT_MS = 10000;

const OBJECT_ID_PATTERN =
  /^[0-9a-f]{24}$/i;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export function parseTextbeeResponse(
  value: unknown
): string {
  if (
    !isRecord(value) ||
    !isRecord(value.data)
  ) {
    throw new Error(
      "INVALID_TEXTBEE_RESPONSE"
    );
  }

  const data = value.data;

  if (
    data.success !== true ||
    data.recipientCount !== 1 ||
    typeof data.smsBatchId !== "string" ||
    !OBJECT_ID_PATTERN.test(data.smsBatchId)
  ) {
    throw new Error(
      "INVALID_TEXTBEE_RESPONSE"
    );
  }

  return data.smsBatchId.toLowerCase();
}

export function classifyTextbeeError(
  status: number
): {
  status: SmsStatus;
  errorCode: string;
} {
  switch (status) {
    case 401:
    case 403:
      return {
        status: "failed",
        errorCode: "TEXTBEE_AUTH_REJECTED",
      };

    case 429:
      return {
        status: "failed",
        errorCode: "TEXTBEE_LIMIT_REACHED",
      };

    case 422:
      return {
        status: "unknown",
        errorCode: "TEXTBEE_IDEMPOTENCY_CONFLICT",
      };

    case 409:
      return {
        status: "unknown",
        errorCode: "TEXTBEE_REQUEST_UNCERTAIN",
      };

    case 503:
      return {
        status: "unknown",
        errorCode: "TEXTBEE_UNAVAILABLE",
      };

    default:
      return {
        status: "unknown",
        errorCode: "TEXTBEE_HTTP_ERROR",
      };
  }
}

async function sendTextbeeSms(
  request: SmsRequest
): Promise<SmsResult> {
  const config = getSmsConfig();

  const provider = resolveSmsProvider(
    config.mode,
    process.env.SMS_PROVIDER
  );

  if (
    config.mode !== "production" ||
    provider !== "textbee" ||
    !config.productionEnabled ||
    config.testMode
  ) {
    throw new Error(
      "TEXTBEE_SEND_NOT_AUTHORIZED"
    );
  }

  const apiKey = config.textbeeApiKey;
  const deviceId = config.textbeeDeviceId;

  if (
    !apiKey ||
    !deviceId ||
    !OBJECT_ID_PATTERN.test(deviceId)
  ) {
    throw new Error(
      "INVALID_TEXTBEE_CONFIGURATION"
    );
  }

  const baseResult = {
    mode: "production" as const,
    referenceId: request.referenceId,
    simulated: false,
    segments: null,
    createdAt: new Date().toISOString(),
  };

  function failure(
    status: SmsStatus,
    errorCode: string
  ): SmsResult {
    return {
      ...baseResult,
      success: false,
      status,
      providerId: null,
      errorCode,
      errorMessage:
        "SMS request was not confirmed.",
    };
  }

  if (
    !isValidPhone(request.to) ||
    !/^\+55[1-9]\d9\d{8}$/.test(request.to)
  ) {
    return failure(
      "failed",
      "INVALID_PHONE"
    );
  }

  const body = request.body.trim();

  if (!body || body.length > 1600) {
    return failure(
      "failed",
      "INVALID_MESSAGE"
    );
  }

  if (
    !request.referenceId ||
    !UUID_PATTERN.test(request.referenceId)
  ) {
    return failure(
      "failed",
      "INVALID_SMS_REFERENCE"
    );
  }

  try {
    const response = await fetch(
      API_URL,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "Idempotency-Key":
            request.referenceId.toLowerCase(),
        },

        body: JSON.stringify({
          deviceId,
          recipients: [request.to],
          message: body,
        }),

        signal: AbortSignal.timeout(
          TIMEOUT_MS
        ),

        cache: "no-store",

        redirect: "error",
      }
    );

    if (response.status !== 200) {
      const outcome =
        classifyTextbeeError(
          response.status
        );

      return failure(
        outcome.status,
        outcome.errorCode
      );
    }

    const payload: unknown =
      await response.json();

    const providerId =
      parseTextbeeResponse(payload);

    return {
      ...baseResult,
      success: true,
      status: "queued",
      providerId,
      errorCode: null,
      errorMessage: null,
    };
  } catch {
    return failure(
      "unknown",
      "TEXTBEE_EXECUTION_UNKNOWN"
    );
  }
}

export const textbeeSmsProvider: SmsProvider =
  Object.freeze({
    name: "textbee",

    supportedModes: ["production"] as const,

    send: sendTextbeeSms,
  });
