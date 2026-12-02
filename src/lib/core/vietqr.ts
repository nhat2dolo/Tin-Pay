import { maskBankAccount } from "@/lib/core/prompt-guard";

export const MAX_VIETQR_PAYLOAD_LENGTH = 1024;
export const NAPAS_GUID = "A000000727";

export interface NapasBankInfo {
  shortName: string;
  name: string;
}

export const NAPAS_BIN_MAP: Readonly<Record<string, NapasBankInfo>> = {
  "970436": { shortName: "VCB", name: "Vietcombank" },
  "970422": { shortName: "MB", name: "MBBank" },
  "970407": { shortName: "TCB", name: "Techcombank" },
  "970418": { shortName: "BIDV", name: "BIDV" },
  "970415": { shortName: "CTG", name: "VietinBank" },
  "970405": { shortName: "AGR", name: "Agribank" },
  "970416": { shortName: "ACB", name: "ACB" },
  "970423": { shortName: "TPB", name: "TPBank" },
  "970432": { shortName: "VPB", name: "VPBank" },
  "970403": { shortName: "STB", name: "Sacombank" },
  "970437": { shortName: "HDB", name: "HDBank" },
  "970441": { shortName: "VIB", name: "VIB" },
  "970448": { shortName: "OCB", name: "OCB" },
  "970426": { shortName: "MSB", name: "MSB" },
  "970443": { shortName: "SHB", name: "SHB" },
  "970431": { shortName: "EIB", name: "Eximbank" },
  "970428": { shortName: "NAB", name: "Nam A Bank" },
  "970406": { shortName: "DAB", name: "DongA Bank" },
  "970429": { shortName: "SCB", name: "SCB" },
  "970454": { shortName: "BVBank", name: "BVBank" },
  "970449": { shortName: "LPB", name: "LPBank" },
  "970414": { shortName: "MBV", name: "MBV (OceanBank)" },
  "970438": { shortName: "BVB", name: "BaoViet Bank" },
  "970427": { shortName: "VAB", name: "VietABank" },
  "970419": { shortName: "NCB", name: "NCB" },
  "970424": { shortName: "SHBVN", name: "Shinhan Bank" },
  "970452": { shortName: "KLB", name: "KienlongBank" },
  "970409": { shortName: "BAB", name: "Bac A Bank" },
  "970458": { shortName: "UOB", name: "UOB Vietnam" },
  "970412": { shortName: "PVCB", name: "PVcomBank" },
  "970440": { shortName: "SEAB", name: "SeABank" },
  "971005": { shortName: "VTMONEY", name: "Viettel Money" },
  "971011": { shortName: "VNPT", name: "VNPT Money" },
  "546034": { shortName: "CAKE", name: "Cake by VPBank" },
  "546035": { shortName: "UBANK", name: "Ubank by VPBank" },
  "963388": { shortName: "TIMO", name: "Timo by BVBank" },
};

export type VietQrErrorCode =
  | "EMPTY_PAYLOAD"
  | "PAYLOAD_TOO_LONG"
  | "INVALID_CRC"
  | "INVALID_TLV_STRUCTURE"
  | "DUPLICATE_TLV_TAG"
  | "MISSING_TAG_38"
  | "INVALID_NAPAS_GUID"
  | "MISSING_BENEFICIARY_DATA";

/** Wallet brand inferred from the NAPAS beneficiary BIN + account prefix / reference label. */
export type WalletProvider = "momo" | "zalopay";

/** BVBank BIN used by MoMo / ZaloPay wallet-to-bank VietQR (`99MM...` / `99ZP...` virtual accounts). */
export const WALLET_QR_BANK_BIN = "970454";

export interface VietQrParseResult {
  isValid: boolean;
  crcValid: boolean;
  errorCode: VietQrErrorCode | null;
  warnings: string[];
  pointOfInitiation: string | null;
  isDynamic: boolean;
  guid: string | null;
  bankBin: string | null;
  bankShortName: string | null;
  bankName: string | null;
  /** Raw account/card number — use server-side only for HMAC hashing; never persist or return to UI. */
  accountNumber: string | null;
  accountDisplayMasked: string | null;
  serviceCode: string | null;
  currencyCode: string | null;
  amountVnd: number | null;
  countryCode: string | null;
  merchantName: string | null;
  purpose: string | null;
  /** Tag 62 sub-tag 05 (Reference Label), e.g. `MOMOW2W...` on MoMo wallet-to-wallet QR. */
  referenceLabel: string | null;
  walletProvider: WalletProvider | null;
}

interface TlvParseResult {
  ok: boolean;
  errorCode?: "INVALID_TLV_STRUCTURE" | "DUPLICATE_TLV_TAG";
  tags: Map<string, string>;
}

function parseTlvMap(raw: string): TlvParseResult {
  const tags = new Map<string, string>();
  let offset = 0;

  while (offset < raw.length) {
    if (offset + 4 > raw.length) {
      return { ok: false, errorCode: "INVALID_TLV_STRUCTURE", tags };
    }

    const tag = raw.slice(offset, offset + 2);
    const lenStr = raw.slice(offset + 2, offset + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      return { ok: false, errorCode: "INVALID_TLV_STRUCTURE", tags };
    }

    const length = Number.parseInt(lenStr, 10);
    const valueStart = offset + 4;
    const valueEnd = valueStart + length;
    if (valueEnd > raw.length) {
      return { ok: false, errorCode: "INVALID_TLV_STRUCTURE", tags };
    }

    if (tags.has(tag)) {
      return { ok: false, errorCode: "DUPLICATE_TLV_TAG", tags };
    }

    tags.set(tag, raw.slice(valueStart, valueEnd));
    offset = valueEnd;
  }

  return { ok: true, tags };
}

function formatTlv(tag: string, value: string): string {
  const length = String(value.length).padStart(2, "0");
  return `${tag}${length}${value}`;
}

/**
 * Computes CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF, no reflection/XOR).
 */
export function computeCrc16CcittFalse(input: string): string {
  const bytes = Buffer.from(input, "utf8");
  let crc = 0xffff;

  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Pure helper to build a valid EMVCo / VietQR payload with computed CRC-16/CCITT-FALSE.
 */
export function buildVietQrPayload(params: {
  bin: string;
  accountNumber: string;
  serviceCode?: "QRIBFTTA" | "QRIBFTTC" | string | null;
  amountVnd?: number;
  purpose?: string;
  /** Tag 62 sub-tag 05 (Reference Label), emitted before sub-tag 08 per EMVCo ordering. */
  referenceLabel?: string;
  merchantName?: string;
  isDynamic?: boolean;
  currencyCode?: string;
  countryCode?: string;
  guid?: string;
}): string {
  const beneficiary =
    formatTlv("00", params.bin) + formatTlv("01", params.accountNumber);

  let tag38Value =
    formatTlv("00", params.guid ?? NAPAS_GUID) + formatTlv("01", beneficiary);

  if (params.serviceCode !== null) {
    tag38Value += formatTlv("02", params.serviceCode ?? "QRIBFTTA");
  }

  const parts = [
    formatTlv("00", "01"),
    formatTlv("01", params.isDynamic ? "12" : "11"),
    formatTlv("38", tag38Value),
    formatTlv("53", params.currencyCode ?? "704"),
  ];

  if (params.amountVnd !== undefined && params.amountVnd > 0) {
    parts.push(formatTlv("54", String(Math.round(params.amountVnd))));
  }

  parts.push(formatTlv("58", params.countryCode ?? "VN"));

  if (params.merchantName) {
    parts.push(formatTlv("59", params.merchantName));
  }

  if (params.purpose || params.referenceLabel) {
    const additionalData =
      (params.referenceLabel ? formatTlv("05", params.referenceLabel) : "") +
      (params.purpose ? formatTlv("08", params.purpose) : "");
    parts.push(formatTlv("62", additionalData));
  }

  const withoutCrc = `${parts.join("")}6304`;
  return `${withoutCrc}${computeCrc16CcittFalse(withoutCrc)}`;
}

/**
 * Detects MoMo / ZaloPay wallet VietQR. Both route through BVBank BIN `970454`:
 * - `momo`: account starts with `99MM` or Reference Label starts with `MOMOW2W`.
 * - `zalopay`: account starts with `99ZP`.
 * Matching is case-insensitive. This is a display/telemetry hint only, not an authenticity proof.
 */
function detectWalletProvider(
  bankBin: string | null,
  accountNumber: string | null,
  referenceLabel: string | null
): WalletProvider | null {
  if (bankBin !== WALLET_QR_BANK_BIN) {
    return null;
  }

  const account = accountNumber?.toUpperCase() ?? "";
  const label = referenceLabel?.toUpperCase() ?? "";

  if (account.startsWith("99MM") || label.startsWith("MOMOW2W")) {
    return "momo";
  }
  if (account.startsWith("99ZP")) {
    return "zalopay";
  }
  return null;
}

function invalidResult(
  errorCode: VietQrErrorCode,
  crcValid = false,
  warnings: string[] = []
): VietQrParseResult {
  return {
    isValid: false,
    crcValid,
    errorCode,
    warnings,
    pointOfInitiation: null,
    isDynamic: false,
    guid: null,
    bankBin: null,
    bankShortName: null,
    bankName: null,
    accountNumber: null,
    accountDisplayMasked: null,
    serviceCode: null,
    currencyCode: null,
    amountVnd: null,
    countryCode: null,
    merchantName: null,
    purpose: null,
    referenceLabel: null,
    walletProvider: null,
  };
}

/**
 * Parses and verifies an EMVCo VietQR payload strictly (length <= 1024, CRC-16/CCITT-FALSE, Tag 38).
 */
export function parseVietQr(rawInput: string): VietQrParseResult {
  const payload = rawInput.trim();
  if (!payload) {
    return invalidResult("EMPTY_PAYLOAD");
  }

  if (payload.length > MAX_VIETQR_PAYLOAD_LENGTH) {
    return invalidResult("PAYLOAD_TOO_LONG");
  }

  if (payload.length < 12 || payload.slice(-8, -4) !== "6304") {
    return invalidResult("INVALID_CRC");
  }

  const declaredCrc = payload.slice(-4);
  if (!/^[0-9A-Fa-f]{4}$/.test(declaredCrc)) {
    return invalidResult("INVALID_CRC");
  }

  const computedCrc = computeCrc16CcittFalse(payload.slice(0, -4));
  if (declaredCrc.toUpperCase() !== computedCrc) {
    return invalidResult("INVALID_CRC");
  }

  const rootTlv = parseTlvMap(payload);
  if (!rootTlv.ok) {
    return invalidResult(rootTlv.errorCode ?? "INVALID_TLV_STRUCTURE", true);
  }

  const tag38Raw = rootTlv.tags.get("38");
  if (!tag38Raw) {
    return invalidResult("MISSING_TAG_38", true);
  }

  const tag38 = parseTlvMap(tag38Raw);
  if (!tag38.ok) {
    return invalidResult(tag38.errorCode ?? "INVALID_TLV_STRUCTURE", true);
  }

  const guid = tag38.tags.get("00") ?? null;
  if (!guid || guid.toUpperCase() !== NAPAS_GUID) {
    return invalidResult("INVALID_NAPAS_GUID", true);
  }

  const beneficiaryRaw = tag38.tags.get("01");
  if (!beneficiaryRaw) {
    return invalidResult("MISSING_BENEFICIARY_DATA", true);
  }

  const beneficiary = parseTlvMap(beneficiaryRaw);
  if (!beneficiary.ok) {
    return invalidResult(beneficiary.errorCode ?? "INVALID_TLV_STRUCTURE", true);
  }

  const bankBin = beneficiary.tags.get("00")?.trim() ?? null;
  const accountNumber = beneficiary.tags.get("01")?.trim() ?? null;
  if (!bankBin || !accountNumber) {
    return invalidResult("MISSING_BENEFICIARY_DATA", true);
  }

  const warnings: string[] = [];
  const rawServiceCode = tag38.tags.get("02")?.trim() ?? null;
  let serviceCode: string;

  if (!rawServiceCode) {
    serviceCode = "QRIBFTTA";
    warnings.push("DEFAULTED_SERVICE_CODE_QRIBFTTA");
  } else {
    serviceCode = rawServiceCode.toUpperCase();
    if (serviceCode !== "QRIBFTTA" && serviceCode !== "QRIBFTTC") {
      warnings.push("UNEXPECTED_SERVICE_CODE");
    }
  }

  const pointOfInitiation = rootTlv.tags.get("01") ?? null;
  const isDynamic = pointOfInitiation === "12";

  const currencyCode = rootTlv.tags.get("53") ?? null;
  if (currencyCode && currencyCode !== "704") {
    warnings.push("NON_VND_CURRENCY");
  }

  const rawAmount = rootTlv.tags.get("54");
  let amountVnd: number | null = null;
  if (rawAmount !== undefined) {
    if (/^\d{1,13}(?:\.\d{1,2})?$/.test(rawAmount)) {
      const parsedAmount = Number(rawAmount);
      if (Number.isFinite(parsedAmount) && parsedAmount >= 0) {
        amountVnd = parsedAmount;
      } else {
        warnings.push("INVALID_AMOUNT_FORMAT");
      }
    } else {
      warnings.push("INVALID_AMOUNT_FORMAT");
    }
  }

  if (isDynamic && amountVnd !== null && amountVnd > 0) {
    warnings.push("DYNAMIC_PREFILLED_AMOUNT");
  }

  const countryCode = rootTlv.tags.get("58") ?? null;
  if (countryCode && countryCode.toUpperCase() !== "VN") {
    warnings.push("NON_VN_COUNTRY");
  }

  const rawMerchantName = rootTlv.tags.get("59");
  let merchantName: string | null = null;
  if (rawMerchantName !== undefined) {
    if (
      /[\u200B-\u200D\uFEFF\u2060\u202A-\u202E\u2066-\u2069\x00-\x1F\x7F]/.test(
        rawMerchantName
      )
    ) {
      warnings.push("SUSPICIOUS_MERCHANT_NAME_BIDI");
    }
    merchantName =
      rawMerchantName
        .replace(
          /[\u200B-\u200D\uFEFF\u2060\u202A-\u202E\u2066-\u2069\x00-\x1F\x7F]/g,
          ""
        )
        .trim() || null;
  }

  let purpose: string | null = null;
  let referenceLabel: string | null = null;
  const tag62Raw = rootTlv.tags.get("62");
  if (tag62Raw) {
    const tag62 = parseTlvMap(tag62Raw);
    if (tag62.ok) {
      purpose = tag62.tags.get("08")?.trim() || null;
      referenceLabel = tag62.tags.get("05")?.trim() || null;
    } else if (tag62.errorCode === "DUPLICATE_TLV_TAG") {
      return invalidResult("DUPLICATE_TLV_TAG", true);
    } else {
      warnings.push("MALFORMED_TAG_62");
    }
  }

  const bankInfo = NAPAS_BIN_MAP[bankBin] ?? null;
  if (!bankInfo) {
    warnings.push("UNKNOWN_NAPAS_BIN");
  }

  return {
    isValid: true,
    crcValid: true,
    errorCode: null,
    warnings,
    pointOfInitiation,
    isDynamic,
    guid,
    bankBin,
    bankShortName: bankInfo?.shortName ?? null,
    bankName: bankInfo?.name ?? null,
    accountNumber,
    accountDisplayMasked: maskBankAccount(accountNumber),
    serviceCode,
    currencyCode,
    amountVnd,
    countryCode,
    merchantName,
    purpose,
    referenceLabel,
    walletProvider: detectWalletProvider(bankBin, accountNumber, referenceLabel),
  };
}
