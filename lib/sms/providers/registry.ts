import "server-only";

import { mockSmsProvider } from "./mock";
import { twilioSmsProvider } from "./twilio";
import { textbeeSmsProvider } from "./textbee";

import type {
  SmsProvider,
  SmsProviderName,
} from "./provider";

const providers: Readonly<
  Record<SmsProviderName, SmsProvider>
> = Object.freeze({
  mock: mockSmsProvider,
  twilio: twilioSmsProvider,
  textbee: textbeeSmsProvider,
});

export function getSmsProvider(
  name: SmsProviderName
): SmsProvider {
  if (!Object.hasOwn(providers, name)) {
    throw new Error("SMS_PROVIDER_NOT_FOUND");
  }

  return providers[name];
}
