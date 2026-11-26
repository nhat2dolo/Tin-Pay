"use client";

const NAPAS_GUID = "A000000727";
const MAX_VIETQR_PAYLOAD_LENGTH = 1024;

interface NapasBankInfo {
  shortName: string;
  name: string;
}

const NAPAS_BIN_MAP: Readonly<Record<string, NapasBankInfo>> = {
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

export interface ClientVietQrPreview {
  isValid: boolean;
  bankBin: string | null;
  bankShortName: string | null;
  bankName: string | null;
  serviceCode: string | null;
  transferType: "bank_account" | "bank_card" | "other";
  accountNumber: string | null;
  accountMasked: string | null;
  merchantName: string | null;
  amountVnd: number | null;
  purpose: string | null;
}

function parseTlvMapClient(
  raw: string
): { ok: boolean; tags: Map<string, string> } {
  const tags = new Map<string, string>();
  let offset = 0;

  while (offset < raw.length) {
    if (offset + 4 > raw.length) {
      return { ok: false, tags };
    }
    const tag = raw.slice(offset, offset + 2);
    const lenStr = raw.slice(offset + 2, offset + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      return { ok: false, tags };
    }
    const length = Number.parseInt(lenStr, 10);
    const valueStart = offset + 4;
    const valueEnd = valueStart + length;
    if (valueEnd > raw.length) {
      return { ok: false, tags };
    }
    tags.set(tag, raw.slice(valueStart, valueEnd));
    offset = valueEnd;
  }

  return { ok: true, tags };
}

function computeCrc16CcittFalseBrowser(input: string): string {
  const bytes = new TextEncoder().encode(input);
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

function maskAccountLocal(rawAccount: string): string {
  const compact = rawAccount.replace(/\s+/g, "");
  if (compact.length <= 4) {
    return "****";
  }
  return `****${compact.slice(-4)}`;
}

/**
 * Pure browser VietQR parser (uses TextEncoder, zero Node Buffer) for local Safe Checkout Sandbox preview only.
 * Unmasked account details never leave browser memory.
 */
export function parseVietQrClientPreview(
  rawInput: string
): ClientVietQrPreview | null {
  const payload = rawInput.trim();
  if (!payload || payload.length > MAX_VIETQR_PAYLOAD_LENGTH) {
    return null;
  }

  if (payload.length < 12 || payload.slice(-8, -4) !== "6304") {
    return null;
  }

  const declaredCrc = payload.slice(-4);
  if (!/^[0-9A-Fa-f]{4}$/.test(declaredCrc)) {
    return null;
  }

  const computedCrc = computeCrc16CcittFalseBrowser(payload.slice(0, -4));
  if (declaredCrc.toUpperCase() !== computedCrc) {
    return null;
  }

  const rootTlv = parseTlvMapClient(payload);
  if (!rootTlv.ok) {
    return null;
  }

  const tag38Raw = rootTlv.tags.get("38");
  if (!tag38Raw) {
    return null;
  }

  const tag38 = parseTlvMapClient(tag38Raw);
  if (!tag38.ok) {
    return null;
  }

  const guid = tag38.tags.get("00") ?? null;
  if (!guid || guid.toUpperCase() !== NAPAS_GUID) {
    return null;
  }

  const beneficiaryRaw = tag38.tags.get("01");
  if (!beneficiaryRaw) {
    return null;
  }

  const beneficiary = parseTlvMapClient(beneficiaryRaw);
  if (!beneficiary.ok) {
    return null;
  }

  const bankBin = beneficiary.tags.get("00")?.trim() || null;
  const accountNumber = beneficiary.tags.get("01")?.trim() || null;
  if (!bankBin || !accountNumber) {
    return null;
  }

  const rawServiceCode = tag38.tags.get("02")?.trim() || null;
  const serviceCode = rawServiceCode
    ? rawServiceCode.toUpperCase()
    : "QRIBFTTA";
  const transferType =
    serviceCode === "QRIBFTTA"
      ? "bank_account"
      : serviceCode === "QRIBFTTC"
        ? "bank_card"
        : "other";

  const rawAmount = rootTlv.tags.get("54");
  let amountVnd: number | null = null;
  if (rawAmount !== undefined) {
    const num = Number(rawAmount);
    if (Number.isFinite(num) && num >= 0) {
      amountVnd = num;
    }
  }

  const merchantName = rootTlv.tags.get("59")?.trim() || null;

  let purpose: string | null = null;
  const tag62Raw = rootTlv.tags.get("62");
  if (tag62Raw) {
    const tag62 = parseTlvMapClient(tag62Raw);
    if (tag62.ok) {
      purpose = tag62.tags.get("08")?.trim() || null;
    }
  }

  const bankInfo = NAPAS_BIN_MAP[bankBin] ?? null;

  return {
    isValid: true,
    bankBin,
    bankShortName: bankInfo?.shortName ?? null,
    bankName: bankInfo?.name ?? null,
    serviceCode,
    transferType,
    accountNumber,
    accountMasked: maskAccountLocal(accountNumber),
    merchantName,
    amountVnd,
    purpose,
  };
}
