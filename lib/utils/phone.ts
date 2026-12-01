
export function normalizePhone(value: string): string | null {
  if (!/^[+\d\s()-]+$/.test(value)) {
    return null;
  }

  let digits = value.replace(/\D/g, "");

  if (digits.length === 13 && digits.startsWith("55")) {
    digits = digits.slice(2);
  }

  if (!/^[1-9][0-9]9[0-9]{8}$/.test(digits)) {
    return null;
  }

  return `+55${digits}`;
}

export function formatPhoneInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);

  if (digits.length === 0) {
    return "";
  }

  if (digits.length <= 2) {
    return `(${digits}`;
  }

  if (digits.length <= 7) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  }

  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatStoredPhone(value: string): string {
  const normalized = normalizePhone(value);

  if (!normalized) {
    return value;
  }

  return formatPhoneInput(normalized.slice(3));
}
