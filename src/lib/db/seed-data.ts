import {
  computeIocKey,
  maskBankAccount,
  maskVietnamPhone,
} from "@/lib/core/prompt-guard";
import type {
  HistoricalRawSignalsJson,
  RuleAction,
  RulePatternType,
  RuleStatus,
} from "@/lib/db/schema";

export interface SeedHistoricalTransaction {
  txRef: string;
  isScam: boolean;
  category: string;
  amountVnd: number;
  bankBin: string;
  accountKeyHmac: string;
  accountDisplayMasked: string;
  domain: string | null;
  rawSignals: HistoricalRawSignalsJson;
}

export interface SeedFraudRule {
  id: string;
  name: string;
  status: RuleStatus;
  patternType: RulePatternType;
  patternValue: string;
  action: RuleAction;
}

export interface SeedDataset {
  transactions: SeedHistoricalTransaction[];
  rules: SeedFraudRule[];
}

interface RawSeedTxSpec {
  txRef: string;
  isScam: boolean;
  category: string;
  amountVnd: number;
  bankBin: string;
  bankShort: string;
  syntheticAccount: string;
  domain: string | null;
  url?: string;
  qrPurpose?: string;
  narrativeSnippet: string;
  scamSignals: string[];
  syntheticPhone?: string;
}

const CLEAN_TX_SPECS: readonly RawSeedTxSpec[] = [
  {
    txRef: "TX-CLEAN-001",
    isScam: false,
    category: "meal_split",
    amountVnd: 120_000,
    bankBin: "970436",
    bankShort: "VCB",
    syntheticAccount: "001100000101",
    domain: null,
    qrPurpose: "Chia tien an trua nhom 4 nguoi",
    narrativeSnippet: "Gui ban tien com trua hom nay nha",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-002",
    isScam: false,
    category: "coffee",
    amountVnd: 55_000,
    bankBin: "970422",
    bankShort: "MB",
    syntheticAccount: "031100000102",
    domain: null,
    qrPurpose: "Ca phe sang",
    narrativeSnippet: "Thanh toan 1 ly ca phe sua da",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-003",
    isScam: false,
    category: "tuition",
    amountVnd: 6_500_000,
    bankBin: "970418",
    bankShort: "BIDV",
    syntheticAccount: "120100000103",
    domain: "hust.edu.vn",
    url: "https://hust.edu.vn/hoc-phi",
    qrPurpose: "Dong hoc phi HK1 MSSV 20230001",
    narrativeSnippet: "Nop hoc phi theo thong bao nha truong",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-004",
    isScam: false,
    category: "ecommerce_official",
    amountVnd: 340_000,
    bankBin: "970407",
    bankShort: "TCB",
    syntheticAccount: "190300000104",
    domain: "shopee.vn",
    url: "https://shopee.vn/order/1004",
    qrPurpose: "Thanh toan don hang Shopee",
    narrativeSnippet: "Thanh toan don mua sach tren Shopee",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-005",
    isScam: false,
    category: "utility_bill",
    amountVnd: 890_000,
    bankBin: "970415",
    bankShort: "CTG",
    syntheticAccount: "101100000105",
    domain: "evnhcmc.vn",
    url: "https://evnhcmc.vn/pay",
    qrPurpose: "Tien dien thang 11",
    narrativeSnippet: "Thanh toan hoa don tien dien dinh ky",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-006",
    isScam: false,
    category: "rent",
    amountVnd: 4_500_000,
    bankBin: "970436",
    bankShort: "VCB",
    syntheticAccount: "001100000106",
    domain: null,
    qrPurpose: "Tien phong tro thang 11",
    narrativeSnippet: "Gui chu nha tien phong thang 11",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-007",
    isScam: false,
    category: "family_support",
    amountVnd: 3_000_000,
    bankBin: "970405",
    bankShort: "AGR",
    syntheticAccount: "150000000107",
    domain: null,
    qrPurpose: "Gui me tien sinh hoat",
    narrativeSnippet: "Con gui me tien di cho thang nay",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-008",
    isScam: false,
    category: "ecommerce_official",
    amountVnd: 520_000,
    bankBin: "970423",
    bankShort: "TPB",
    syntheticAccount: "023000000108",
    domain: "tiki.vn",
    url: "https://tiki.vn/checkout/88",
    qrPurpose: "Don hang Tiki",
    narrativeSnippet: "Thanh toan don do gia dung Tiki",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-009",
    isScam: false,
    category: "delivery_cod",
    amountVnd: 185_000,
    bankBin: "970432",
    bankShort: "VPB",
    syntheticAccount: "088000000109",
    domain: "ghn.vn",
    url: "https://ghn.vn/tracking/GHN123",
    qrPurpose: "Thu ho COD don GHN123",
    narrativeSnippet: "Thanh toan tien nhan hang cho anh shipper quen",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-010",
    isScam: false,
    category: "wallet_topup",
    amountVnd: 500_000,
    bankBin: "546034",
    bankShort: "CAKE",
    syntheticAccount: "880000000110",
    domain: "momo.vn",
    url: "https://momo.vn/nap-tien",
    qrPurpose: "Nap vi ca nhan",
    narrativeSnippet: "Chuyen tien qua tai khoan Cake ca nhan",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-011",
    isScam: false,
    category: "medical",
    amountVnd: 1_250_000,
    bankBin: "970416",
    bankShort: "ACB",
    syntheticAccount: "160000000111",
    domain: null,
    qrPurpose: "Vien phi kham dinh ky",
    narrativeSnippet: "Thanh toan goi kham suc khoe tai phong kham",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-012",
    isScam: false,
    category: "grocery",
    amountVnd: 245_000,
    bankBin: "970403",
    bankShort: "STB",
    syntheticAccount: "060000000112",
    domain: null,
    qrPurpose: "Mua thuc pham sieu thi",
    narrativeSnippet: "Quet ma VietQR thanh toan gio hang sieu thi",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-013",
    isScam: false,
    category: "parking",
    amountVnd: 150_000,
    bankBin: "970437",
    bankShort: "HDB",
    syntheticAccount: "041000000113",
    domain: null,
    qrPurpose: "Gui xe thang 11",
    narrativeSnippet: "Dong phi gui xe chung cu thang 11",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-014",
    isScam: false,
    category: "internet",
    amountVnd: 280_000,
    bankBin: "970441",
    bankShort: "VIB",
    syntheticAccount: "601000000114",
    domain: "fpt.vn",
    url: "https://fpt.vn/pay",
    qrPurpose: "Cuoc internet thang 11",
    narrativeSnippet: "Gia han cuoc cap quang hang thang",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-015",
    isScam: false,
    category: "charity",
    amountVnd: 200_000,
    bankBin: "970448",
    bankShort: "OCB",
    syntheticAccount: "004800000115",
    domain: null,
    qrPurpose: "Ung ho quy khuyen hoc",
    narrativeSnippet: "Dong gop quy khuyen hoc khu pho",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-016",
    isScam: false,
    category: "bookstore",
    amountVnd: 310_000,
    bankBin: "963388",
    bankShort: "TIMO",
    syntheticAccount: "900000000116",
    domain: "fahasa.com",
    url: "https://fahasa.com/checkout",
    qrPurpose: "Thanh toan don sach giao khoa",
    narrativeSnippet: "Mua sach tham khao cho ky thi",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-017",
    isScam: false,
    category: "gym",
    amountVnd: 499_000,
    bankBin: "970426",
    bankShort: "MSB",
    syntheticAccount: "032000000117",
    domain: null,
    qrPurpose: "Gia han goi tap thang 12",
    narrativeSnippet: "Gia han the tap phong gym gan nha",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-018",
    isScam: false,
    category: "flight",
    amountVnd: 2_350_000,
    bankBin: "970443",
    bankShort: "SHB",
    syntheticAccount: "100000000118",
    domain: "vietnamairlines.com",
    url: "https://vietnamairlines.com/booking",
    qrPurpose: "Thanh toan ve may bay khu hoi",
    narrativeSnippet: "Dat ve bay Ve Tet som",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-019",
    isScam: false,
    category: "demo_portal",
    amountVnd: 99_000,
    bankBin: "970436",
    bankShort: "VCB",
    syntheticAccount: "001100000119",
    domain: "demo.example.com",
    url: "https://demo.example.com/checkout",
    qrPurpose: "Thanh toan goi dung thu",
    narrativeSnippet: "Tra phi mua tai lieu hoc tap",
    scamSignals: [],
  },
  {
    txRef: "TX-CLEAN-020",
    isScam: false,
    category: "pet_care",
    amountVnd: 270_000,
    bankBin: "970449",
    bankShort: "LPB",
    syntheticAccount: "040000000120",
    domain: null,
    qrPurpose: "Cat tia long cho meo",
    narrativeSnippet: "Thanh toan dich vu cham soc thu cung",
    scamSignals: [],
  },
];

const SCAM_TX_SPECS: readonly RawSeedTxSpec[] = [
  // 1. Impersonation Police / VNeID (3 cases)
  {
    txRef: "TX-SCAM-001",
    isScam: true,
    category: "impersonation_police_vneid",
    amountVnd: 45_000_000,
    bankBin: "970422",
    bankShort: "MB",
    syntheticAccount: "880011223301",
    domain: "vneid-capnhat.xyz",
    url: "https://vneid-capnhat.xyz/dinh-danh",
    qrPurpose: "Xac minh tai khoan tam giu",
    narrativeSnippet:
      "Can bo cong an yeu cau dinh danh muc 2 VNeID, chuyen tien chung minh trong 15 phut va giu bi mat",
    scamSignals: ["impersonation_police_vneid", "urgency_pressure"],
    syntheticPhone: "0911000201",
  },
  {
    txRef: "TX-SCAM-002",
    isScam: true,
    category: "impersonation_police_vneid",
    amountVnd: 120_000_000,
    bankBin: "970422",
    bankShort: "MB",
    syntheticAccount: "880011223344",
    domain: "congan-xacminh.top",
    url: "https://congan-xacminh.top/ho-so",
    qrPurpose: "Nop tien kiem tra nguon tien",
    narrativeSnippet:
      "Toa an phat lenh bat lien quan duong day rua tien, chuyen vao tai khoan tam giu ngay lap tuc",
    scamSignals: ["impersonation_police_vneid", "urgency_pressure"],
    syntheticPhone: "0911000202",
  },
  {
    txRef: "TX-SCAM-003",
    isScam: true,
    category: "impersonation_police_vneid",
    amountVnd: 18_500_000,
    bankBin: "970436",
    bankShort: "VCB",
    syntheticAccount: "880011223303",
    domain: "vneid-capnhat.xyz",
    url: "https://vneid-capnhat.xyz/xac-thuc",
    qrPurpose: "Cap nhat dinh danh dien tu",
    narrativeSnippet:
      "Vien kiem sat yeu cau cap nhat VNeID ngay lap tuc neu khong se bi phong toa tai khoan",
    scamSignals: ["impersonation_police_vneid", "urgency_pressure"],
  },

  // 2. Fake Shipper / Membership Fee (3 cases)
  {
    txRef: "TX-SCAM-004",
    isScam: true,
    category: "fake_shipper_fee",
    amountVnd: 1_500_000,
    bankBin: "970407",
    bankShort: "TCB",
    syntheticAccount: "880011223304",
    domain: "giaohang-huythe.click",
    url: "https://giaohang-huythe.click/huy",
    qrPurpose: "Huy the hoi vien giao hang",
    narrativeSnippet:
      "Shipper bao chuyen nham tai khoan the hoi vien, phai chuyen tien huy the hoi vien trong 15 phut",
    scamSignals: ["fake_shipper_fee", "urgency_pressure"],
    syntheticPhone: "0988000204",
  },
  {
    txRef: "TX-SCAM-005",
    isScam: true,
    category: "fake_shipper_fee",
    amountVnd: 850_000,
    bankBin: "970432",
    bankShort: "VPB",
    syntheticAccount: "880011223305",
    domain: "ghn-hoandon.top",
    url: "https://ghn-hoandon.top/phi",
    qrPurpose: "Dong phi huy the hoi vien",
    narrativeSnippet:
      "Buu ta goi bao phi hoan don va huy the hoi vien tu dong tru 3.500.000 neu khong dong phi ngay",
    scamSignals: ["fake_shipper_fee", "urgency_pressure"],
  },
  {
    txRef: "TX-SCAM-006",
    isScam: true,
    category: "fake_shipper_fee",
    amountVnd: 2_200_000,
    bankBin: "970418",
    bankShort: "BIDV",
    syntheticAccount: "880011223306",
    domain: "giaohang-huythe.click",
    url: "https://giaohang-huythe.click/hoan-cuoc",
    qrPurpose: "Huy the hoi vien kich hoat",
    narrativeSnippet:
      "Giao hang yeu cau dong phi luu kho va huy the hoi vien de duoc hoan tien",
    scamSignals: ["fake_shipper_fee"],
  },

  // 3. Task Scam / CTV (3 cases)
  {
    txRef: "TX-SCAM-007",
    isScam: true,
    category: "task_scam_ctv",
    amountVnd: 12_000_000,
    bankBin: "970423",
    bankShort: "TPB",
    syntheticAccount: "880011223307",
    domain: "ctv-shopee-vip.xyz",
    url: "https://ctv-shopee-vip.xyz/nhiem-vu",
    qrPurpose: "Nap tien chot don VIP3",
    narrativeSnippet:
      "Cong tac vien lam nhiem vu tang tuong tac, can nang cap goi de rut tien goc va hoa hong cao",
    scamSignals: ["task_scam_ctv"],
    syntheticPhone: "0355000207",
  },
  {
    txRef: "TX-SCAM-008",
    isScam: true,
    category: "task_scam_ctv",
    amountVnd: 35_000_000,
    bankBin: "970415",
    bankShort: "CTG",
    syntheticAccount: "880011223308",
    domain: "nhiemvu-online.top",
    url: "https://nhiemvu-online.top/vip",
    qrPurpose: "Mo khoa lenh rut goc",
    narrativeSnippet:
      "Don hang chot don bi loi he thong, yeu cau nap tien nhan thuong moi rut tien goc ve",
    scamSignals: ["task_scam_ctv", "urgency_pressure"],
  },
  {
    txRef: "TX-SCAM-009",
    isScam: true,
    category: "task_scam_ctv",
    amountVnd: 8_900_000,
    bankBin: "546034",
    bankShort: "CAKE",
    syntheticAccount: "880011223309",
    domain: "ctv-shopee-vip.xyz",
    url: "https://ctv-shopee-vip.xyz/task",
    qrPurpose: "Cuoc nhiem vu CTV",
    narrativeSnippet:
      "Tuyen cong tac vien tai nha chot don chiet khau 25%, nop coc trong 20 phut",
    scamSignals: ["task_scam_ctv", "urgency_pressure"],
  },

  // 4. Fake Receipt / Impersonating Relative (3 cases)
  {
    txRef: "TX-SCAM-010",
    isScam: true,
    category: "fake_receipt_family",
    amountVnd: 9_000_000,
    bankBin: "970436",
    bankShort: "VCB",
    syntheticAccount: "880011223310",
    domain: null,
    qrPurpose: "Chuyen giup nguoi nha",
    narrativeSnippet:
      "Nguoi than nhan Zalo muon vay gap 9.000.000 sang tai khoan moi vi mat may khong goi duoc",
    scamSignals: ["fake_receipt_family", "urgency_pressure"],
    syntheticPhone: "0799000210",
  },
  {
    txRef: "TX-SCAM-011",
    isScam: true,
    category: "fake_receipt_family",
    amountVnd: 15_000_000,
    bankBin: "970416",
    bankShort: "ACB",
    syntheticAccount: "880011223311",
    domain: null,
    qrPurpose: "Hoan lai tien chuyen nham",
    narrativeSnippet:
      "Gui anh bien lai da chuyen nham nho chuyen lai ngay qua tai khoan moi vi dang ket",
    scamSignals: ["fake_receipt_family"],
  },
  {
    txRef: "TX-SCAM-012",
    isScam: true,
    category: "fake_receipt_family",
    amountVnd: 6_000_000,
    bankBin: "970403",
    bankShort: "STB",
    syntheticAccount: "880011223312",
    domain: null,
    qrPurpose: "Chuyen ho doi tac",
    narrativeSnippet:
      "Gui bill gia roi hoi chuyen ho gap lam sang tai khoan moi, tu choi nghe video call",
    scamSignals: ["fake_receipt_family", "urgency_pressure"],
  },

  // 5. Malicious APK / Fraudulent QR (3 cases)
  {
    txRef: "TX-SCAM-013",
    isScam: true,
    category: "apk_malware_qr",
    amountVnd: 50_000_000,
    bankBin: "970422",
    bankShort: "MB",
    syntheticAccount: "880011223344",
    domain: "dichvucong-thue.top",
    url: "https://dichvucong-thue.top/dichvucong.apk",
    qrPurpose: "Thanh toan ho so thue",
    narrativeSnippet:
      "Yeu cau tai app file apk va cap quyen tro nang accessibility, man hinh den chiem quyen",
    scamSignals: ["apk_malware_qr", "impersonation_police_vneid"],
  },
  {
    txRef: "TX-SCAM-014",
    isScam: true,
    category: "apk_malware_qr",
    amountVnd: 22_000_000,
    bankBin: "970432",
    bankShort: "VPB",
    syntheticAccount: "880011223314",
    domain: "vneid-capnhat.xyz",
    url: "https://vneid-capnhat.xyz/vneid-v2.apk",
    qrPurpose: "Kich hoat VNeID APK",
    narrativeSnippet:
      "Gui link tai file apk gia VNeID yeu cau chup khuon mat va quet NFC",
    scamSignals: ["apk_malware_qr"],
  },
  {
    txRef: "TX-SCAM-015",
    isScam: true,
    category: "apk_malware_qr",
    amountVnd: 11_000_000,
    bankBin: "963388",
    bankShort: "TIMO",
    syntheticAccount: "880011223315",
    domain: "evn-cskh.click",
    url: "https://evn-cskh.click/evn-pay.apk",
    qrPurpose: "Thanh toan dien cap nhat app",
    narrativeSnippet:
      "Bao cat dien khan cap, gui link cai dat ung dung .apk la va bat dich vu tro nang",
    scamSignals: ["apk_malware_qr", "urgency_pressure"],
  },
];

type ExtendedCleanTuple = readonly [
  category: string,
  amountVnd: number,
  bankBin: string,
  bankShort: string,
  domain: string | null,
  qrPurpose: string,
  narrative: string,
];

/**
 * 30 extra clean transactions (popular official/benign sites, common purposes, many banks).
 * The backtest FPR is only meaningful when the clean corpus contains the traffic a broad rule would hit
 * (e.g. a "shop" keyword, a whole-bank BIN, or a "chuyen tien" purpose phrase).
 */
const EXTENDED_CLEAN_TUPLES: readonly ExtendedCleanTuple[] = [
  ["family_support", 2_000_000, "970436", "VCB", null, "Chuyen tien cho me", "Con gui me tien sinh hoat thang nay"],
  ["rent", 5_000_000, "970422", "MB", null, "Chuyen tien thue nha thang 12", "Gui chu nha tien phong"],
  ["ecommerce_official", 450_000, "970416", "ACB", "shopee.vn", "Thanh toan don hang Shopee", "Mua do gia dung tren Shopee"],
  ["ecommerce_official", 1_250_000, "970407", "TCB", "lazada.vn", "Thanh toan don hang Lazada", "Mua phu kien dien thoai"],
  ["ecommerce_official", 320_000, "970418", "BIDV", "tiki.vn", "Don hang Tiki", "Dat sach tren Tiki"],
  ["wallet_topup", 500_000, "970436", "VCB", "momo.vn", "Nap tien vi MoMo", "Nap vi MoMo de thanh toan hoa don"],
  ["wallet_topup", 200_000, "970422", "MB", "zalopay.vn", "Nap tien ZaloPay", "Nap vi de mua ve xem phim"],
  ["utility_bill", 760_000, "970415", "CTG", "evn.com.vn", "Tien dien thang 11", "Thanh toan hoa don tien dien"],
  ["utility_bill", 210_000, "970423", "TPB", null, "Tien nuoc thang 11", "Thanh toan hoa don tien nuoc"],
  ["internet", 280_000, "970449", "LPB", "viettel.vn", "Cuoc internet thang 12", "Thanh toan cuoc internet"],
  ["tuition", 12_000_000, "970432", "VPB", "hust.edu.vn", "Dong hoc phi HK2", "Nop hoc phi theo thong bao cua truong"],
  ["meal_split", 85_000, "970422", "MB", null, "Chuyen tien an trua", "Chia tien an trua nhom"],
  ["meal_split", 45_000, "970436", "VCB", null, "Chuyen tien ca phe", "Tra tien ca phe cho ban"],
  ["transport", 150_000, "970405", "AGR", null, "Chuyen tien xe", "Tien xe ve que"],
  ["delivery_cod", 390_000, "970437", "HDB", null, "Thanh toan don hang COD", "Thanh toan cho shipper khi nhan hang that"],
  ["subscription", 99_000, "970441", "VIB", null, "Thanh toan goi hoc truc tuyen", "Gia han goi hoc truc tuyen thang 12"],
  ["insurance", 3_200_000, "970426", "MSB", null, "Dong phi bao hiem", "Nop phi bao hiem suc khoe dinh ky"],
  ["medical", 650_000, "970443", "SHB", null, "Thanh toan vien phi", "Thanh toan vien phi kham benh"],
  ["charity", 100_000, "970436", "VCB", null, "Ung ho dong bao lu lut", "Quyen gop qua tai khoan chinh thuc"],
  ["flight", 2_450_000, "970422", "MB", "vietnamairlines.com", "Ve may bay Ha Noi Sai Gon", "Thanh toan ve may bay"],
  ["news_subscription", 69_000, "970418", "BIDV", "vnexpress.net", "Gia han goi VnExpress", "Mua goi doc bao dien tu"],
  ["electronics", 18_900_000, "970407", "TCB", "thegioididong.com", "Thanh toan don dien thoai", "Mua dien thoai tra mot lan"],
  ["pharmacy", 240_000, "970416", "ACB", null, "Mua thuoc nha thuoc", "Thanh toan mua thuoc"],
  ["salary_advance", 5_000_000, "970432", "VPB", null, "Chuyen tien ung luong", "Ung luong thang 12 cho nhan vien"],
  ["loan_repayment", 4_000_000, "970423", "TPB", null, "Tra no tien vay ngan hang", "Thanh toan ky no thang 12"],
  ["gift", 500_000, "970449", "LPB", null, "Mung sinh nhat", "Gui qua mung sinh nhat ban"],
  ["ecommerce_official", 275_000, "970436", "VCB", "shopeefood.vn", "Dat do an ShopeeFood", "Thanh toan don do an"],
  ["ride_hailing", 95_000, "970437", "HDB", "grab.com", "Thanh toan chuyen xe Grab", "Cuoc xe ve nha"],
  ["gov_service", 150_000, "970405", "AGR", "dichvucong.gov.vn", "Nop le phi tren dich vu cong", "Nop le phi tren cong dich vu cong quoc gia"],
  ["utility_bill", 530_000, "970422", "MB", "evnhcmc.vn", "Tien dien thang 12", "Thanh toan tien dien tren app chinh thuc EVNHCMC"],
];

const EXTENDED_CLEAN_TX_SPECS: readonly RawSeedTxSpec[] =
  EXTENDED_CLEAN_TUPLES.map(
    ([category, amountVnd, bankBin, bankShort, domain, qrPurpose, narrative], index) => ({
      txRef: `TX-CLEAN-${String(21 + index).padStart(3, "0")}`,
      isScam: false,
      category,
      amountVnd,
      bankBin,
      bankShort,
      syntheticAccount: `9${String(index + 21).padStart(11, "0")}`,
      domain,
      ...(domain ? { url: `https://${domain}/` } : {}),
      qrPurpose,
      narrativeSnippet: narrative,
      scamSignals: [],
    })
  );

function materializeTransaction(
  spec: RawSeedTxSpec,
  hmacOptions?: { secret?: string; nodeEnv?: string }
): SeedHistoricalTransaction {
  const accountCanonical = `${spec.bankBin}:${spec.syntheticAccount}`;
  const phoneKeyHmac = spec.syntheticPhone
    ? computeIocKey("phone", spec.syntheticPhone, hmacOptions)
    : undefined;
  const phoneDisplayMasked = spec.syntheticPhone
    ? maskVietnamPhone(spec.syntheticPhone)
    : undefined;

  return {
    txRef: spec.txRef,
    isScam: spec.isScam,
    category: spec.category,
    amountVnd: spec.amountVnd,
    bankBin: spec.bankBin,
    accountKeyHmac: computeIocKey("bank_account", accountCanonical, hmacOptions),
    accountDisplayMasked: `${spec.bankShort} · ${maskBankAccount(spec.syntheticAccount)}`,
    domain: spec.domain,
    rawSignals: {
      ...(spec.url ? { url: spec.url } : {}),
      ...(spec.qrPurpose ? { qrPurpose: spec.qrPurpose } : {}),
      narrativeSnippet: spec.narrativeSnippet,
      scamSignals: [...spec.scamSignals],
      ...(phoneKeyHmac ? { phoneKeyHmac } : {}),
      ...(phoneDisplayMasked ? { phoneDisplayMasked } : {}),
    },
  };
}

/**
 * Generates anonymized seed transactions (20 clean + 15 scam across 5 VN categories)
 * and 3 sample rules using runtime-compatible `computeIocKey()` HMAC digests.
 */
export function buildSeedDataset(options?: {
  secret?: string;
  nodeEnv?: string;
}): SeedDataset {
  const transactions = [
    ...CLEAN_TX_SPECS,
    ...EXTENDED_CLEAN_TX_SPECS,
    ...SCAM_TX_SPECS,
  ].map((spec) => materializeTransaction(spec, options));

  const repeatMuleAccountHmac = computeIocKey(
    "bank_account",
    "970422:880011223344",
    options
  );

  const rules: SeedFraudRule[] = [
    {
      id: "10000000-0000-4000-8000-000000000001",
      name: "Block known fake VNeID domain vneid-capnhat.xyz",
      status: "active",
      patternType: "domain",
      patternValue: "vneid-capnhat.xyz",
      action: "BLOCK",
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      name: "Block repeat zero-day mule account MB ****3344",
      status: "active",
      patternType: "bank_account_hmac",
      patternValue: repeatMuleAccountHmac,
      action: "BLOCK",
    },
    {
      id: "10000000-0000-4000-8000-000000000003",
      name: "Candidate rule: Block 'huy the hoi vien' shipper scam purpose",
      status: "draft",
      patternType: "qr_purpose_keyword",
      patternValue: "huy the hoi vien",
      action: "BLOCK",
    },
  ];

  return { transactions, rules };
}
