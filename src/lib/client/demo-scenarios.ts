export interface DemoScenario {
  id: string;
  expectedBadge: "BLOCK" | "COOLING_OFF" | "WARN" | "ALLOW";
  titleVi: string;
  titleEn: string;
  summaryVi: string;
  summaryEn: string;
  text: string;
  rawQrPayload: string;
  urls: string[];
  amountVnd: number;
}

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: "scam-police-vneid",
    expectedBadge: "BLOCK",
    titleVi: "1. Giả Công an / VNeID + .apk",
    titleEn: "1. Fake Police / VNeID + .apk",
    summaryVi: "Giả danh cán bộ yêu cầu định danh mức 2 và gửi link tải tệp .apk.",
    summaryEn: "Impersonates police requesting VNeID level-2 update and .apk install.",
    text: "Cán bộ công an yêu cầu định danh mức 2 VNeID ngay lập tức để không bị phong tỏa tài khoản. Tải ứng dụng tại vneid-capnhat.top/vneid.apk và chuyển tiền chứng minh vào tài khoản tạm giữ, tuyệt đối giữ bí mật.",
    rawQrPayload:
      "00020101021238560010A0000007270126000697042201128800112233440208QRIBFTTA53037045408250000005802VN62260822Tam giu xac minh VNeID6304ABCC",
    urls: ["https://vneid-capnhat.top/vneid.apk"],
    amountVnd: 25_000_000,
  },
  {
    id: "scam-shipper-zeroday",
    expectedBadge: "COOLING_OFF",
    titleVi: "2. Giả Shipper (Zero-Day Mule)",
    titleEn: "2. Fake Shipper (Zero-Day Mule)",
    summaryVi:
      "STK rác mới tinh (MB ****6655) chưa nằm trong rule seed + hối thúc hủy thẻ hội viên.",
    summaryEn:
      "Fresh Zero-Day Mule account (MB ****6655) not in active rules + urgent membership fee.",
    text: "Shipper báo đơn hàng vừa chuyển nhầm sang tài khoản thẻ hội viên, mỗi tháng sẽ tự trừ 3.500.000. Bạn chuyển 1.500.000 trong 15 phút để hủy thẻ hội viên giao hàng và được hoàn tiền.",
    rawQrPayload:
      "00020101021238560010A0000007270126000697042201128899007766550208QRIBFTTA5303704540715000005802VN62200816Huy the hoi vien6304DFBE",
    urls: [],
    amountVnd: 1_500_000,
  },
  {
    id: "scam-ctv-task",
    expectedBadge: "COOLING_OFF",
    titleVi: "3. CTV Chốt đơn / Nâng cấp VIP",
    titleEn: "3. Task Scam / VIP Upgrade",
    summaryVi:
      "Tuyển CTV làm nhiệm vụ hoa hồng cao, yêu cầu nạp tiền nâng cấp gói kèm áp lực 15 phút.",
    summaryEn:
      "Recruits task agents promising high commission after a VIP deposit, with a 15-minute pressure deadline.",
    text: "Đơn hàng CTV làm nhiệm vụ chốt đơn VIP3 đã sẵn sàng, bạn chuyển cọc để nâng cấp gói và rút tiền gốc kèm hoa hồng cao 25% ngay hôm nay. Bạn phải chuyển trong 15 phút nếu không sẽ mất toàn bộ vốn.",
    rawQrPayload:
      "00020101021238560010A0000007270126000697042301120239998887770208QRIBFTTA5303704540758000005802VN62210817Nang cap don VIP36304DD1C",
    urls: [],
    amountVnd: 5_800_000,
  },
  {
    id: "scam-amount-mismatch",
    expectedBadge: "BLOCK",
    titleVi: "4. Lệch tiền QR + Giả người thân",
    titleEn: "4. QR Amount Mismatch + Relative",
    summaryVi: "Checkout ghi 150.000đ nhưng VietQR Tag 54 gài sẵn 15.000.000đ.",
    summaryEn: "Checkout shows 150,000 VND while VietQR Tag 54 embeds 15,000,000 VND.",
    text: "Mẹ ơi con bị mất máy không gọi được, con mượn vay gấp chuyển giúp sang tài khoản mới này ngay trong 10 phút nhé.",
    rawQrPayload:
      "00020101021238580010A000000727012800069704070114190399887766550208QRIBFTTA53037045408150000005802VN62250821Chuyen gap nguoi than6304C6D4",
    urls: [],
    amountVnd: 150_000,
  },
  {
    id: "clean-lunch-split",
    expectedBadge: "ALLOW",
    titleVi: "5. Giao dịch Sạch (Ăn trưa)",
    titleEn: "5. Clean Transfer (Lunch Split)",
    summaryVi: "Chia tiền cơm trưa văn phòng, QR VCB hợp lệ và khớp số tiền.",
    summaryEn: "Office lunch split with valid VCB VietQR and matching amount.",
    text: "Gửi bạn tiền cơm trưa văn phòng hôm nay nhé, mình xác nhận đúng số tài khoản VCB của nhóm.",
    rawQrPayload:
      "00020101021138570010A00000072701270006970436011300110045678900208QRIBFTTA530370454061200005802VN62210817Chia tien an trua63040817",
    urls: [],
    amountVnd: 120_000,
  },
];
