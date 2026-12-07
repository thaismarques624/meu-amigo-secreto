import "server-only";

import type {
  SmsConfig,
  SmsMode,
} from "./types";

import {
  resolveSmsProvider,
} from "./providers/selection";

const TRIAL_TEMPLATE =
  "sms_event_notifications";

export function isValidPhone(
  value: string
): boolean {
  return /^\+[1-9]\d{7,14}$/.test(value);
}

function getEnv(
  name: string
): string | null {
  return process.env[name]?.trim() || null;
}

export function getSmsConfig(): SmsConfig {
  const rawMode =
    getEnv("SMS_MODE") ?? "mock";

  if (
    rawMode !== "mock" &&
    rawMode !== "trial" &&
    rawMode !== "production"
  ) {
    throw new Error("INVALID_SMS_MODE");
  }

  const mode: SmsMode = rawMode;

  const provider = resolveSmsProvider(
    mode,
    getEnv("SMS_PROVIDER")
  );

  const rawTestMode =
    getEnv("SMS_TEST_MODE");

  const rawProductionEnabled =
    getEnv("SMS_PRODUCTION_ENABLED");

  const config: SmsConfig = {
    mode,

    accountSid:
      provider === "twilio"
        ? getEnv("TWILIO_ACCOUNT_SID")
        : null,

    authToken:
      provider === "twilio"
        ? getEnv("TWILIO_AUTH_TOKEN")
        : null,

    from:
      provider === "twilio"
        ? getEnv("TWILIO_PHONE_NUMBER")
        : null,

    textbeeApiKey:
      provider === "textbee"
        ? getEnv("TEXTBEE_API_KEY")
        : null,

    textbeeDeviceId:
      provider === "textbee"
        ? getEnv("TEXTBEE_DEVICE_ID")
        : null,

    testPhone:
      getEnv("SMS_TEST_PHONE_NUMBER"),

    trialTemplate:
      getEnv("SMS_TRIAL_TEMPLATE") ??
      TRIAL_TEMPLATE,

    productionEnabled:
      rawProductionEnabled === "true",

    testMode:
      rawTestMode === "true",
  };

  // Mock never requires credentials.

  if (mode === "mock") {
    return config;
  }

  // Validate explicit boolean configuration.

  if (
    rawTestMode !== "true" &&
    rawTestMode !== "false"
  ) {
    throw new Error(
      "INVALID_SMS_TEST_MODE"
    );
  }

  // Production requires explicit authorization.

  if (mode === "production") {
    if (!config.productionEnabled) {
      throw new Error(
        "SMS_PRODUCTION_DISABLED"
      );
    }

    if (rawTestMode !== "false") {
      throw new Error(
        "SMS_PRODUCTION_TEST_MODE_CONFLICT"
      );
    }
  }

  // Twilio trial restrictions.

  if (mode === "trial") {
    if (!config.testMode) {
      throw new Error(
        "SMS_TRIAL_REQUIRES_TEST_MODE"
      );
    }

    if (
      config.trialTemplate !== TRIAL_TEMPLATE
    ) {
      throw new Error(
        "INVALID_SMS_TRIAL_TEMPLATE"
      );
    }
  }

  // Textbee configuration.

  if (provider === "textbee") {
    if (!config.textbeeApiKey) {
      throw new Error(
        "TEXTBEE_API_KEY_NOT_CONFIGURED"
      );
    }

    if (!config.textbeeDeviceId) {
      throw new Error(
        "TEXTBEE_DEVICE_ID_NOT_CONFIGURED"
      );
    }

    return config;
  }

  // Twilio configuration.

  if (
    !config.accountSid ||
    !/^AC[0-9a-fA-F]{32}$/.test(
      config.accountSid
    )
  ) {
    throw new Error(
      "INVALID_TWILIO_ACCOUNT_SID"
    );
  }

  if (!config.authToken) {
    throw new Error(
      "TWILIO_AUTH_TOKEN_NOT_CONFIGURED"
    );
  }

  if (
    !config.from ||
    !isValidPhone(config.from)
  ) {
    throw new Error(
      "INVALID_TWILIO_PHONE_NUMBER"
    );
  }

  // Validate isolated test recipient.

  if (config.testMode) {
    if (
      !config.testPhone ||
      !isValidPhone(config.testPhone)
    ) {
      throw new Error(
        "INVALID_SMS_TEST_PHONE_NUMBER"
      );
    }

    if (config.testPhone === config.from) {
      throw new Error(
        "INVALID_SMS_TEST_RECIPIENT"
      );
    }
  }

  return config;
}
