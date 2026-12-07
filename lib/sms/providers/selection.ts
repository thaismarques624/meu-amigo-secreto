import "server-only";

import type { SmsMode } from "../types";
import type { SmsProviderName } from "./provider";

export function resolveSmsProvider(
  mode: SmsMode,
  configuredProvider?: string | null
): SmsProviderName {
  const provider =
    configuredProvider?.trim() ||
    (mode === "mock" ? "mock" : "twilio");

  if (
    provider !== "mock" &&
    provider !== "twilio" &&
    provider !== "textbee"
  ) {
    throw new Error("INVALID_SMS_PROVIDER");
  }

  if (mode === "mock" && provider !== "mock") {
    throw new Error("SMS_PROVIDER_MODE_CONFLICT");
  }

  if (mode === "trial" && provider !== "twilio") {
    throw new Error("SMS_PROVIDER_MODE_CONFLICT");
  }

  if (mode === "production" && provider === "mock") {
    throw new Error("SMS_PROVIDER_MODE_CONFLICT");
  }

  return provider;
}