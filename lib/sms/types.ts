export type SmsMode = "mock" | "trial" | "production";

export type SmsStatus =
  | "simulated"
  | "accepted"
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "undelivered"
  | "failed"
  | "unknown";

export interface SmsRequest {
  to: string;
  body: string;
  referenceId?: string;
}

export interface SmsResult {
  success: boolean;
  mode: SmsMode;
  status: SmsStatus;
  providerId: string | null;
  referenceId?: string;
  simulated: boolean;
  segments: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface SmsConfig {
  textbeeApiKey?: string | null;
  textbeeDeviceId?: string | null;
  mode: SmsMode;
  accountSid: string | null;
  authToken: string | null;
  from: string | null;
  testPhone: string | null;
  trialTemplate: string;
  productionEnabled: boolean;
  testMode: boolean;
}
