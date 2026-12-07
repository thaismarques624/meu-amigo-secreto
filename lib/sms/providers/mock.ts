import "server-only";

import { randomUUID } from "node:crypto";

import { isValidPhone } from "../config";

import type {
  SmsRequest,
  SmsResult,
} from "../types";

import type { SmsProvider } from "./provider";

export const mockSmsProvider: SmsProvider =
  Object.freeze({
    name: "mock",

    supportedModes: ["mock"] as const,

    async send(
      request: SmsRequest
    ): Promise<SmsResult> {
      const baseResult = {
        mode: "mock" as const,
        referenceId: request.referenceId,
        simulated: true,
        segments: null,
        createdAt: new Date().toISOString(),
      };

      if (!isValidPhone(request.to)) {
        return {
          ...baseResult,
          success: false,
          status: "failed",
          providerId: null,
          errorCode: "INVALID_PHONE",
          errorMessage:
            "Invalid recipient phone number.",
        };
      }

      const body = request.body.trim();

      if (!body || body.length > 1600) {
        return {
          ...baseResult,
          success: false,
          status: "failed",
          providerId: null,
          errorCode: "INVALID_MESSAGE",
          errorMessage:
            "Invalid message body.",
        };
      }

      return {
        ...baseResult,
        success: true,
        status: "simulated",
        providerId: `mock_${randomUUID()}`,
        errorCode: null,
        errorMessage: null,
      };
    },
  });