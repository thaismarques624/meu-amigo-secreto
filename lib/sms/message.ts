 import "server-only";

// ==================================================
// TYPES
// ==================================================

export type SmsEncoding = "GSM-7" | "Unicode";

export interface SecretSantaMessageInput {
  recipientName: string;
  secretFriendName: string;
}

export interface SecretSantaMessage {
  body: string;
  encoding: SmsEncoding;
  characters: number;
  segments: number;
}

// ==================================================
// CONSTANTS
// ==================================================

const MAX_NAME_LENGTH = 100;

const GSM_BASIC = new Set(
  Array.from(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ" +
      "ÆæßÉ !\"#¤%&'()*+,-./0123456789" +
      ":;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZ" +
      "ÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyz" +
      "äöñüà"
  )
);

const GSM_EXTENDED = new Set(
  Array.from("\f^{}\\[~]|€")
);

// ==================================================
// NAME NORMALIZATION
// ==================================================

function normalizeName(value: string): string {
  if (typeof value !== "string") {
    throw new Error("INVALID_SMS_PARTICIPANT_NAME");
  }

  const normalized = value
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .trim();

  if (
    normalized.length < 2 ||
    normalized.length > MAX_NAME_LENGTH
  ) {
    throw new Error("INVALID_SMS_PARTICIPANT_NAME");
  }

  if (/[\p{Cc}\p{Cs}]/u.test(normalized)) {
    throw new Error("UNSUPPORTED_SMS_CHARACTER");
  }

  return normalized;
}

// ==================================================
// GSM-7 COMPATIBILITY
// ==================================================

export function isGsm7Compatible(
  value: string
): boolean {
  return Array.from(value).every(
    (character) =>
      GSM_BASIC.has(character) ||
      GSM_EXTENDED.has(character)
  );
}

function normalizeForGsm7(value: string): string {
  const candidate = value
    .replace(/[‘’]/gu, "'")
    .replace(/[“”]/gu, '"')
    .replace(/[‐‑‒–—―]/gu, "-")
    .replace(/…/gu, "...")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");

  // Preserve the original name if conversion
  // would still require Unicode.

  return isGsm7Compatible(candidate)
    ? candidate
    : value;
}

// ==================================================
// ENCODING DETECTION
// ==================================================

export function detectSmsEncoding(
  value: string
): SmsEncoding {
  return isGsm7Compatible(value)
    ? "GSM-7"
    : "Unicode";
}

// ==================================================
// GSM-7 UNIT COUNT
// ==================================================

export function countGsm7Units(
  value: string
): number {
  let units = 0;

  for (const character of value) {
    if (GSM_BASIC.has(character)) {
      units += 1;
    } else if (GSM_EXTENDED.has(character)) {
      units += 2;
    } else {
      throw new Error("UNSUPPORTED_SMS_CHARACTER");
    }
  }

  return units;
}

// ==================================================
// UNICODE UNIT COUNT
// ==================================================

export function countUnicodeUnits(
  value: string
): number {
  return value.length;
}

// ==================================================
// SEGMENT CALCULATION
// ==================================================

function calculateSegmentCount(
  characterSizes: number[],
  singleLimit: number,
  multipartLimit: number
): number {
  const totalUnits = characterSizes.reduce(
    (total, size) => total + size,
    0
  );

  if (totalUnits === 0) {
    return 0;
  }

  if (totalUnits <= singleLimit) {
    return 1;
  }

  let segments = 1;
  let currentUnits = 0;

  for (const size of characterSizes) {
    if (currentUnits + size > multipartLimit) {
      segments += 1;
      currentUnits = 0;
    }

    currentUnits += size;
  }

  return segments;
}

export function calculateSmsSegments(
  value: string
): number {
  const encoding = detectSmsEncoding(value);

  if (encoding === "GSM-7") {
    const sizes = Array.from(value).map(
      (character) =>
        GSM_EXTENDED.has(character) ? 2 : 1
    );

    return calculateSegmentCount(
      sizes,
      160,
      153
    );
  }

  const sizes = Array.from(value).map(
    (character) => character.length
  );

  return calculateSegmentCount(
    sizes,
    70,
    67
  );
}

// ==================================================
// MESSAGE BUILDER
// ==================================================

export function buildSecretSantaMessage(
  input: SecretSantaMessageInput
): SecretSantaMessage {
  const recipientName = normalizeName(
    input.recipientName
  );

  const secretFriendName = normalizeName(
    input.secretFriendName
  );

  const firstName = normalizeForGsm7(
    recipientName.split(" ")[0]
  );

  const friendName = normalizeForGsm7(
    secretFriendName
  );

  const body =
    `Ola, ${firstName}! ` +
    `Seu amigo secreto e: ${friendName}. ` +
    "Guarde o segredo! " +
    "Meu Amigo Secreto.";

  const encoding = detectSmsEncoding(body);

  return {
    body,
    encoding,
    characters: Array.from(body).length,
    segments: calculateSmsSegments(body),
  };
}