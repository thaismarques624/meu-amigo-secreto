import "server-only";

import { randomUUID } from "node:crypto";
import twilio from "twilio";

import { getSmsConfig, isValidPhone } from "./config";

import type {
  SmsRequest,
  SmsResult,
  SmsStatus,
} from "./types";

// Map provider statuses to internal statuses.
function normalizeStatus(status: string): SmsStatus {
  const validStatuses: SmsStatus[] = [
    "accepted",
    "queued",
    "sending",
    "sent",
    "delivered",
    "undelivered",
    "failed",
  ];

  if (validStatuses.includes(status as SmsStatus)) {
    return status as SmsStatus;
  }

  return "unknown";
}

// Main SMS service.
export async function sendSms(
  request: SmsRequest
): Promise<SmsResult> {
  const config = getSmsConfig();

  const createdAt = new Date().toISOString();

  const baseResult = {
    mode: config.mode,
    referenceId: request.referenceId,
    createdAt,
  };

  // Validate recipient.
  if (!isValidPhone(request.to)) {
    return {
      ...baseResult,
      success: false,
      status: "failed",
      providerId: null,
      simulated: config.mode === "mock",
      segments: null,
      errorCode: "INVALID_PHONE",
      errorMessage: "Invalid recipient phone number.",
    };
  }

  // Validate message body.
  const body = request.body.trim();

  if (!body || body.length > 1600) {
    return {
      ...baseResult,
      success: false,
      status: "failed",
      providerId: null,
      simulated: config.mode === "mock",
      segments: null,
      errorCode: "INVALID_MESSAGE",
      errorMessage: "Invalid message body.",
    };
  }

  // MOCK MODE
  // No external request is performed.
  if (config.mode === "mock") {
    return {
      ...baseResult,
      success: true,
      status: "simulated",
      providerId: `mock_${randomUUID()}`,
      simulated: true,
      segments: null,
      errorCode: null,
      errorMessage: null,
    };
  }

  // Protect test recipients.
  if (
    config.testMode &&
    request.to !== config.testPhone
  ) {
    return {
      ...baseResult,
      success: false,
      status: "failed",
      providerId: null,
      simulated: false,
      segments: null,
      errorCode: "TEST_RECIPIENT_BLOCKED",
      errorMessage:
        "Recipient is not authorized for test mode.",
    };
  }

  // Prevent sending to the sender itself.
  if (request.to === config.from) {
    return {
      ...baseResult,
      success: false,
      status: "failed",
      providerId: null,
      simulated: false,
      segments: null,
      errorCode: "INVALID_RECIPIENT",
      errorMessage:
        "Sender and recipient must be different.",
    };
  }

  // Additional production protection.
  if (
    config.mode === "production" &&
    !config.productionEnabled
  ) {
    return {
      ...baseResult,
      success: false,
      status: "failed",
      providerId: null,
      simulated: false,
      segments: null,
      errorCode: "PRODUCTION_DISABLED",
      errorMessage: "Production SMS is disabled.",
    };
  }

  try {
    const client = twilio(
      config.accountSid!,
      config.authToken!,
      {
        autoRetry: false,
        timeout: 15000,
      }
    );

    // Trial accounts require predefined templates.
    const messageBody =
      config.mode === "trial"
        ? config.trialTemplate
        : body;

    const message = await client.messages.create({
      from: config.from!,
      to: request.to,
      body: messageBody,
    });

    const status = normalizeStatus(message.status);

    const segments = Number(message.numSegments);

    return {
      ...baseResult,
      success:
        status !== "failed" &&
        status !== "undelivered" &&
        status !== "unknown",
      status,
      providerId: message.sid,
      simulated: false,
      segments:
        Number.isFinite(segments) && segments > 0
          ? segments
          : null,
      errorCode:
        message.errorCode !== null &&
        message.errorCode !== undefined
          ? String(message.errorCode)
          : null,
      errorMessage: message.errorCode
        ? "SMS provider reported an error."
        : null,
    };
  } catch (error: unknown) {
    const providerError = error as {
      code?: number | string;
      status?: number;
    };

    // A timeout or server error may have occurred
    // after the provider accepted the message.
    const httpStatus = providerError?.status;

    const definitiveRejection =
      typeof httpStatus === "number" &&
      httpStatus >= 400 &&
      httpStatus < 500 &&
      httpStatus !== 408;

    return {
      ...baseResult,
      success: false,
      status: definitiveRejection
        ? "failed"
        : "unknown",
      providerId: null,
      simulated: false,
      segments: null,
      errorCode: String(
        providerError?.code ?? "SMS_PROVIDER_ERROR"
      ),
      errorMessage: definitiveRejection
        ? "SMS request rejected by provider."
        : "SMS submission could not be confirmed.",
    };
  }
}