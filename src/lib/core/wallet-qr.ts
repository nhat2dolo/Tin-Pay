/**
 * Parser for wallet "personal QR" payloads that are NOT EMVCo/VietQR but a pipe-delimited deep-link string,
 * e.g. `2|99|<phone>|<name>|<email>|0|0|<amount>|<note>|transfer_myqr` (legacy wallet-style QR; layout UNVERIFIED).
 *
 * Current MoMo/ZaloPay personal QR are plain NAPAS VietQR (handled by parseVietQr); this is a best-effort fallback. The layout is not an official spec, so the parser is deliberately strict about the
 * parts it relies on (VN mobile number at index 2, snake_case tail tag) and tolerant about everything else.
 * Raw name/e-mail are never returned: callers only need the phone (IOC), amount and note.
 */

export interface WalletQrParseResult {
  provider: "momo_personal";
  /** Normalized 10-digit VN mobile number. Raw PII: hash/mask before persisting. */
  phone: string;
  amountVnd: number | null;
  note: string | null;
}

const MAX_WALLET_QR_LENGTH = 512;
const VN_MOBILE_REGEX = /^(?:\+?84|0)(3|5|7|8|9)\d{8}$/;
const TAIL_TAG_REGEX = /^[a-z][a-z0-9_]{3,31}$/i;

export function parseWalletPipeQr(rawInput: string): WalletQrParseResult | null {
  const raw = rawInput.trim();
  if (raw.length < 12 || raw.length > MAX_WALLET_QR_LENGTH || !raw.includes("|")) {
    return null;
  }

  const parts = raw.split("|");
  if (parts.length < 8) {
    return null;
  }

  if (!/^\d{1,2}$/.test(parts[0] ?? "")) {
    return null;
  }

  const phoneRaw = (parts[2] ?? "").trim();
  if (!VN_MOBILE_REGEX.test(phoneRaw)) {
    return null;
  }

  const tail = (parts[parts.length - 1] ?? "").trim();
  if (!TAIL_TAG_REGEX.test(tail)) {
    return null;
  }

  const digits = phoneRaw.replace(/\D/g, "");
  const phone = digits.startsWith("84") ? `0${digits.slice(2)}` : digits;

  const amountRaw = (parts[7] ?? "").trim();
  const amountVnd = /^\d{1,13}$/.test(amountRaw) ? Number(amountRaw) : null;

  const noteRaw = (parts[8] ?? "").trim();
  const note = parts.length >= 10 && noteRaw.length > 0 ? noteRaw.slice(0, 120) : null;

  return { provider: "momo_personal", phone, amountVnd, note };
}
