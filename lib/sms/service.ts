import "server-only";

import { getSmsConfig } from "./config";

import type {
  SmsRequest,
  SmsResult,
} from "./types";

import { getSmsProvider } from "./providers/registry";

import {
  resolveSmsProvider,
} from "./providers/selection";

import {
  supportsMode,
} from "./providers/provider";

export async function sendSms(
  request: SmsRequest
): Promise<SmsResult> {
  const config = getSmsConfig();

  const providerName = resolveSmsProvider(
    config.mode,
    process.env.SMS_PROVIDER
  );

  const provider = getSmsProvider(providerName);

  if (!supportsMode(provider, config.mode)) {
    throw new Error("SMS_PROVIDER_MODE_CONFLICT");
  }

  return provider.send(request);
}
