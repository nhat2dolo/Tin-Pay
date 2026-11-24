export const SUPPORTED_LOCALES = ["vi", "en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "vi";

export interface Dictionary {
  meta: {
    title: string;
    description: string;
  };
  nav: {
    brand: string;
    tagline: string;
    surface1: string;
    surface2: string;
    localeLabel: string;
  };
  home: {
    badge: string;
    title: string;
    subtitle: string;
    skeletonNoticeTitle: string;
    skeletonNoticeBody: string;
    blindSpotsHeading: string;
    blindSpots: {
      zeroDayTitle: string;
      zeroDayBody: string;
      offAppTitle: string;
      offAppBody: string;
    };
    pipelineHeading: string;
    tier1Title: string;
    tier1Body: string;
    tier2Title: string;
    tier2Body: string;
    verdictsHeading: string;
    verdicts: {
      allowLabel: string;
      allowDesc: string;
      warnLabel: string;
      warnDesc: string;
      coolingLabel: string;
      coolingDesc: string;
      blockLabel: string;
      blockDesc: string;
    };
    actions: {
      openWorkspace: string;
      checkHealth: string;
    };
  };
  workspace: {
    badge: string;
    title: string;
    subtitle: string;
    skeletonNoticeTitle: string;
    skeletonNoticeBody: string;
    modulesHeading: string;
    modules: {
      queueTitle: string;
      queueBody: string;
      graphTitle: string;
      graphBody: string;
      backtestTitle: string;
      backtestBody: string;
    };
    loopTitle: string;
    loopBody: string;
    backToShield: string;
  };
  status: {
    sliceTag: string;
    notImplemented: string;
  };
}

export const DICTIONARIES: Record<Locale, Dictionary> = {
  vi: {
    meta: {
      title: "Tin Pay — Trợ Lý An Toàn Tiền-Giao-Dịch | Pre-Payment Shield",
      description:
        "Hệ thống bảo vệ tiền-giao-dịch nhận diện ngữ cảnh lừa đảo ngoài ứng dụng và bàn làm việc Fraud Ops cho đội ngũ Fintech.",
    },
    nav: {
      brand: "Tin Pay",
      tagline: "Lá chắn tiền-giao-dịch & Fraud Ops",
      surface1: "Surface 1: Lá chắn người dùng",
      surface2: "Surface 2: Bàn làm việc Ops",
      localeLabel: "Chuyển ngôn ngữ",
    },
    home: {
      badge: "Surface 1 · Trợ lý tiền-giao-dịch",
      title: "Kiểm tra ngữ cảnh & mã VietQR trước khi bấm chuyển tiền",
      subtitle:
        "Tin Pay bổ trợ lớp phòng thủ danh sách đen (SIMO) bằng cách giải mã kỹ thuật VietQR EMVCo, phân tích URL không SSRF và nhận diện kịch bản thao túng tâm lý ngoài ứng dụng.",
      skeletonNoticeTitle: "Trạng thái hiện tại: Slice 0 Walking Skeleton",
      skeletonNoticeBody:
        "Khung Next.js App Router, hệ song ngữ VI | EN, kết nối Neon HTTP / Postgres cục bộ và endpoint /api/health đã sẵn sàng. Bộ giải mã VietQR, Zero-SSRF URL Forensics và AI Gemini Multimodal sẽ được lắp đặt trong Slice 1 và Slice 2.",
      blindSpotsHeading: "2 điểm mù của cảnh báo truyền thống",
      blindSpots: {
        zeroDayTitle: "1. Tài khoản rác Zero-Day Mule",
        zeroDayBody:
          "Số tài khoản mới chưa có lịch sử tố cáo vẫn qua mặt danh sách đen khi nạn nhân chuẩn bị chuyển tiền.",
        offAppTitle: "2. Ngữ cảnh lừa đảo ngoài app (Off-App)",
        offAppBody:
          "Thao túng tâm lý qua Zalo, SMS, bill giả, công văn VNeID giả, link .apk và mã VietQR gài sẵn số tiền.",
      },
      pipelineHeading: "Kiến trúc phân tích 2 tầng + Fallback HTTP 200",
      tier1Title: "Tầng 1 Deterministic (< 50ms)",
      tier1Body:
        "Client zxing-wasm đọc QR nguyên bản trước khi nén ảnh < 600KB; server kiểm chứng TLV Tag 38 + CRC-16/CCITT-FALSE, URL tĩnh Zero-SSRF, XML Prompt-Injection Guard và truy vấn thẳng Active Rules từ Postgres.",
      tier2Title: "Tầng 2 Gemini Multimodal + Circuit Breaker",
      tier2Body:
        "Phân tích ảnh chụp/tin nhắn với timeout AbortController 8–9s (maxDuration = 60). Nếu AI chậm hoặc quá tải 429, hệ thống hạ cấp an toàn về Tầng 1 và luôn trả HTTP 200.",
      verdictsHeading: "4 mức cảnh báo & hành động ngược",
      verdicts: {
        allowLabel: "ALLOW · An toàn",
        allowDesc: "Không phát hiện dấu hiệu bất thường trên QR, URL hay kịch bản.",
        warnLabel: "WARN · Thận trọng",
        warnDesc: "Có tín hiệu nghi vấn nhẹ, gợi ý đối chiếu thông tin người nhận.",
        coolingLabel: "COOLING-OFF 60s · Tạm dừng",
        coolingDesc:
          "Phát hiện áp lực khẩn cấp; kích hoạt đếm ngược 60s kèm 3 câu hỏi xác minh ngược.",
        blockLabel: "BLOCK · Chặn khẩn cấp",
        blockDesc:
          "Khớp rule lừa đảo đang hiệu lực hoặc dấu hiệu chiếm đoạt rõ ràng.",
      },
      actions: {
        openWorkspace: "Mở Surface 2 (/workspace)",
        checkHealth: "Kiểm tra /api/health",
      },
    },
    workspace: {
      badge: "Surface 2 · Fintech Fraud Ops Workspace",
      title: "Hàng đợi ca Zero-Day, Entity Graph & Historical Backtest",
      subtitle:
        "Không gian vận hành giúp chuyên viên chống gian lận quan sát ca mới (đã ẩn danh PII), kiểm chứng tỷ lệ chặn nhầm trước khi duyệt luật chặn tức thì sang Surface 1.",
      skeletonNoticeTitle: "Trạng thái hiện tại: Slice 0 Walking Skeleton",
      skeletonNoticeBody:
        "Giao diện khung Surface 2 đã thông tuyến và hỗ trợ chuyển ngữ VI | EN. Hàng đợi ca ẩn danh PII, biểu đồ @xyflow/react và động cơ Historical Backtest sẽ được triển khai ở Slice 1–3.",
      modulesHeading: "3 phân khu nghiệp vụ trên bàn làm việc Ops",
      modules: {
        queueTitle: "1. Hàng đợi Zero-Day (Ẩn danh PII)",
        queueBody:
          "Cập nhật qua polling có kiểm tra document.visibilityState để bảo vệ ngân sách Neon Free Tier; tự động che STK, SĐT và CCCD.",
        graphTitle: "2. Fraud Entity Graph (@xyflow/react)",
        graphBody:
          "Liên kết các ca nghi ngờ theo BIN ngân hàng, STK đã mask, tên miền và kịch bản thao túng để phát hiện chiến dịch mới.",
        backtestTitle: "3. Đề xuất Rule + Historical Backtest",
        backtestBody:
          "AI đề xuất rule chặn mới và chạy mô phỏng trên tập giao dịch lịch sử, báo rõ số ca bắt thêm và tỷ lệ False Positive trước khi Approve.",
      },
      loopTitle: "Vòng lặp đồng bộ Zero Server-RAM Cache",
      loopBody:
        "Mọi rule được bấm Approve sẽ ghi thẳng vào PostgreSQL. Surface 1 truy vấn trực tiếp Neon HTTP trong mỗi lượt quét nên quy tắc mới có hiệu lực chặn ngay lập tức.",
      backToShield: "Quay lại Surface 1 (/)",
    },
    status: {
      sliceTag: "SLICE 0 · WALKING SKELETON",
      notImplemented: "Chờ lắp đặt ở Slice tiếp theo",
    },
  },
  en: {
    meta: {
      title: "Tin Pay — Context-Aware Pre-Payment Shield & Fraud Ops",
      description:
        "Dual-surface pre-payment scam detection for off-app social engineering context and fintech fraud operations.",
    },
    nav: {
      brand: "Tin Pay",
      tagline: "Pre-Payment Shield & Fraud Ops",
      surface1: "Surface 1: User Shield",
      surface2: "Surface 2: Ops Workspace",
      localeLabel: "Switch language",
    },
    home: {
      badge: "Surface 1 · Pre-Payment Context Shield",
      title: "Inspect chat context and VietQR payloads before confirming transfer",
      subtitle:
        "Tin Pay complements traditional blacklist systems (SIMO) by deterministically verifying VietQR EMVCo structures, scanning URLs with Zero-SSRF, and flagging off-app social engineering.",
      skeletonNoticeTitle: "Current Status: Slice 0 Walking Skeleton",
      skeletonNoticeBody:
        "Next.js App Router scaffold, VI | EN dictionary, dual-driver Neon HTTP / local Postgres adapter, and /api/health are online. VietQR TLV parsing, URL forensics, and Gemini Multimodal analysis arrive in Slice 1 and Slice 2.",
      blindSpotsHeading: "2 blind spots in legacy blacklist alerts",
      blindSpots: {
        zeroDayTitle: "1. Zero-Day Mule Accounts",
        zeroDayBody:
          "Freshly rented bank accounts with no prior complaint history still appear green at transfer confirmation time.",
        offAppTitle: "2. Off-App Social Engineering Context",
        offAppBody:
          "Manipulation happens across Zalo, SMS, fake receipts, impersonated VNeID notices, .apk links, and pre-filled VietQR codes.",
      },
      pipelineHeading: "2-Tier Detection Pipeline + HTTP 200 Fallback",
      tier1Title: "Tier 1 Deterministic (< 50ms)",
      tier1Body:
        "Client-side zxing-wasm decodes original QR before < 600KB compression; server re-verifies TLV Tag 38 + CRC-16/CCITT-FALSE, static Zero-SSRF URL signals, XML Prompt-Injection Guard, and live Postgres active rules.",
      tier2Title: "Tier 2 Gemini Multimodal + Circuit Breaker",
      tier2Body:
        "Analyzes screenshots and text with an 8–9s AbortController timeout (maxDuration = 60). Transient 429 or timeouts degrade gracefully to Tier 1 while still returning HTTP 200.",
      verdictsHeading: "4 risk verdicts & reverse verification",
      verdicts: {
        allowLabel: "ALLOW · Safe",
        allowDesc: "No suspicious indicators found across QR, URL, or narrative.",
        warnLabel: "WARN · Caution",
        warnDesc: "Minor risk signals detected; verify recipient identity before paying.",
        coolingLabel: "COOLING-OFF 60s · Pause",
        coolingDesc:
          "Urgency pressure detected; enforces a 60s cooldown with 3 reverse-verification questions.",
        blockLabel: "BLOCK · Stop Transfer",
        blockDesc:
          "Matches an active fraud rule or high-confidence scam payload.",
      },
      actions: {
        openWorkspace: "Open Surface 2 (/workspace)",
        checkHealth: "Inspect /api/health",
      },
    },
    workspace: {
      badge: "Surface 2 · Fintech Fraud Ops Workspace",
      title: "Zero-Day Case Queue, Entity Graph & Historical Backtest",
      subtitle:
        "Operational workspace enabling fraud analysts to inspect PII-masked cases, measure false-positive impact on historical transactions, and push live blocking rules to Surface 1.",
      skeletonNoticeTitle: "Current Status: Slice 0 Walking Skeleton",
      skeletonNoticeBody:
        "Surface 2 routing and VI | EN switching are active. The PII-masked case queue, @xyflow/react entity graph, and Historical Backtest engine will be implemented in Slices 1–3.",
      modulesHeading: "3 core Fraud Ops workspace modules",
      modules: {
        queueTitle: "1. Zero-Day Case Queue (PII-Masked)",
        queueBody:
          "Uses visibility-aware polling (document.visibilityState) to protect Neon Free Tier compute while masking bank accounts, phones, and national IDs.",
        graphTitle: "2. Fraud Entity Graph (@xyflow/react)",
        graphBody:
          "Connects emerging reports sharing bank BINs, masked accounts, domains, and scam narratives to uncover coordinated campaigns.",
        backtestTitle: "3. Rule Proposal + Historical Backtest",
        backtestBody:
          "Proposes candidate rules and replays historical transactions to report added fraud catches and false-positive rate before human approval.",
      },
      loopTitle: "Zero Server-RAM Cache Synchronization Loop",
      loopBody:
        "Approved rules persist straight to PostgreSQL. Every Surface 1 scan queries active rules directly over Neon HTTP so new blocks take effect immediately across instances.",
      backToShield: "Back to Surface 1 (/)",
    },
    status: {
      sliceTag: "SLICE 0 · WALKING SKELETON",
      notImplemented: "Scheduled for upcoming slices",
    },
  },
};
