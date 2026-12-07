import "server-only";

import { getSmsConfig } from "./config";
import { buildSecretSantaMessage } from "./message";
import { sendSms } from "./service";

import {
  claimSmsBatch,
  finishSmsAttempt,
} from "./repository";

// ==================================================
// DEPENDENCY CONTRACT
// ==================================================

export interface SmsWorkerDependencies {
  getConfig: typeof getSmsConfig;

  buildMessage: typeof buildSecretSantaMessage;

  send: typeof sendSms;

  claim: typeof claimSmsBatch;

  finish: typeof finishSmsAttempt;

  now: () => number;
}

// ==================================================
// DEFAULT DEPENDENCIES
// ==================================================

export const defaultSmsWorkerDependencies:
  Readonly<SmsWorkerDependencies> = Object.freeze({
    getConfig: getSmsConfig,

    buildMessage: buildSecretSantaMessage,

    send: sendSms,

    claim: claimSmsBatch,

    finish: finishSmsAttempt,

    now: () => Date.now(),
  });