import "server-only";

import type {
  SmsMode,
  SmsRequest,
  SmsResult,
} from "../types";

export type SmsProviderName =
  | "mock"
  | "twilio"
  | "textbee";

export interface SmsProvider {
  readonly name: SmsProviderName;

  readonly supportedModes:
    readonly SmsMode[];

  send(
    request: SmsRequest
  ): Promise<SmsResult>;
}

export function supportsMode(
  provider: SmsProvider,
  mode: SmsMode
): boolean {
  return provider.supportedModes.includes(mode);
}