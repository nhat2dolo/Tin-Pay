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
  shield: {
    heroBadge: string;
    heroTitle: string;
    heroSubtitle: string;
    sandboxBanner: string;
    demoHeading: string;
    demoHint: string;
    uploadHeading: string;
    uploadPrompt: string;
    uploadRules: string;
    uploadProcessing: string;
    uploadClear: string;
    qrFromOriginalOk: string;
    qrNotFoundInImage: string;
    compressedBadge: string;
    rawQrLabel: string;
    rawQrPlaceholder: string;
    chatTextLabel: string;
    chatTextPlaceholder: string;
    urlLabel: string;
    urlPlaceholder: string;
    amountLabel: string;
    amountPlaceholder: string;
    scanButton: string;
    scanningButton: string;
    resetButton: string;
    emptyInputError: string;
    rateLimitError: string;
    imageTooLargeServerError: string;
    badRequestError: string;
    networkError: string;
    imageErrors: {
      UNSUPPORTED_IMAGE_TYPE: string;
      FILE_TOO_LARGE_15MB: string;
      CANVAS_UNAVAILABLE: string;
      IMAGE_DECODE_FAILED: string;
      COMPRESSED_EXCEEDS_600KB: string;
      GENERIC: string;
    };
    verdictEmptyTitle: string;
    verdictEmptyBody: string;
    verdictLabels: {
      ALLOW: string;
      WARN: string;
      COOLING_OFF: string;
      BLOCK: string;
    };
    riskScoreLabel: string;
    ocrContextHeading: string;
    ocrRecipientLabel: string;
    explanationHeading: string;
    tacticsHeading: string;
    questionsHeading: string;
    questionsHint: string;
    iocsHeading: string;
    noIocs: string;
    tierBadgeHeading: string;
    tierLabels: {
      tier2_primary: string;
      tier2_fallback: string;
      tier1_short_circuit: string;
      tier1_fallback: string;
    };
    fallbackReasonLabel: string;
    latencyLabel: string;
    persistedOk: string;
    persistedSkipped: string;
    escalateButton: string;
    escalatingButton: string;
    escalatedDone: string;
    escalateUnavailable: string;
    escalateResolved: string;
    downloadDossier: string;
    printDossier: string;
    checkoutHeading: string;
    checkoutSubheading: string;
    checkoutRecipientLabel: string;
    checkoutUnknownRecipient: string;
    checkoutBankLabel: string;
    checkoutServiceLabel: string;
    checkoutServiceAccount: string;
    checkoutServiceCard: string;
    checkoutAccountLabel: string;
    checkoutRecipientNameLabel: string;
    checkoutShowAccount: string;
    checkoutHideAccount: string;
    checkoutNameMissingNote: string;
    checkoutAmountLabel: string;
    checkoutQrAmountLabel: string;
    checkoutMismatchAlert: string;
    checkoutAllowButton: string;
    checkoutWarnCheckbox: string;
    checkoutWarnButton: string;
    checkoutCoolingBanner: string;
    checkoutCoolingQuestionsHint: string;
    checkoutCoolingButton: string;
    checkoutBlockBanner: string;
    checkoutBlockButton: string;
    checkoutConfirmedTitle: string;
    checkoutConfirmedBody: string;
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
      skeletonNoticeTitle: "Trạng thái hiện tại: Slice 2 Pre-Payment Shield",
      skeletonNoticeBody:
        "Client đọc QR nguyên bản bằng zxing-wasm trước khi nén < 600KB, Tầng 1 Deterministic (< 50ms) và Tầng 2 Gemini Circuit Breaker HTTP 200 đã hoạt động.",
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
        "Phân tích ảnh chụp/tin nhắn với AbortController timeout (8.5s Primary -> 8s Fallback -> Tier 1). Luôn trả HTTP 200 kể cả khi quá tải hoặc thiếu API key.",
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
    shield: {
      heroBadge: "Surface 1 · Lá chắn tiền-giao-dịch",
      heroTitle: "Kiểm tra ảnh chụp, link & mã VietQR trước khi chuyển tiền",
      heroSubtitle:
        "Tự động giải mã VietQR trên ảnh gốc, phát hiện giả danh Công an/Shipper/CTV và dựng màn hình tạm dừng an toàn nếu có dấu hiệu thao túng.",
      sandboxBanner:
        "Môi trường Demo Sandbox — Mọi thao tác trên màn hình này chỉ mô phỏng kiểm tra an toàn, tuyệt đối không thực hiện giao dịch chuyển tiền thật.",
      demoHeading: "5 kịch bản Demo VN 1-Click",
      demoHint: "Bấm chọn 1 tình huống thực tế để nạp nhanh dữ liệu kiểm tra:",
      uploadHeading: "Tải ảnh chụp Zalo / SMS / Bill / VietQR",
      uploadPrompt: "Chọn ảnh chụp màn hình (JPEG, PNG, WebP)",
      uploadRules:
        "Ảnh gốc <= 15MB. Trình duyệt giải mã QR bằng zxing-wasm tự chủ trước khi nén xuống < 600KB.",
      uploadProcessing: "Đang đọc mã QR trên ảnh gốc và tối ưu dung lượng...",
      uploadClear: "Gỡ ảnh",
      qrFromOriginalOk: "Đã giải mã VietQR trực tiếp từ ảnh gốc",
      qrNotFoundInImage: "Không thấy mã QR trong ảnh — chuyển phân tích ngữ cảnh",
      compressedBadge: "Dung lượng sau nén",
      rawQrLabel: "Chuỗi VietQR EMVCo (tự điền từ ảnh hoặc dán thủ công)",
      rawQrPlaceholder: "00020101021238...6304XXXX",
      chatTextLabel:
        "Nội dung tin nhắn / cuộc gọi (không bắt buộc nếu ảnh đã có nội dung chat)",
      chatTextPlaceholder:
        "Ví dụ: Shipper báo chuyển nhầm thẻ hội viên, yêu cầu chuyển 1.500.000 trong 15 phút để hủy...",
      urlLabel: "Đường link đáng ngờ đính kèm (mỗi link 1 dòng hoặc cách nhau dấu phẩy)",
      urlPlaceholder: "https://vneid-capnhat.top/vneid.apk",
      amountLabel: "Số tiền dự kiến chuyển tại màn hình Checkout (VND)",
      amountPlaceholder: "150000",
      scanButton: "Kiểm tra an toàn ngay",
      scanningButton: "Đang phân tích Tầng 1 + AI...",
      resetButton: "Làm mới",
      emptyInputError:
        "Vui lòng tải ảnh chụp, dán tin nhắn, nhập link hoặc chuỗi VietQR để kiểm tra.",
      rateLimitError:
        "Bạn đang quét quá nhanh (giới hạn 15 lần/phút). Vui lòng thử lại sau {seconds} giây.",
      imageTooLargeServerError:
        "Ảnh gửi lên vượt giới hạn xử lý của máy chủ. Vui lòng chọn ảnh gọn hơn (< 600KB).",
      badRequestError:
        "Dữ liệu đầu vào chưa hợp lệ hoặc thiếu ảnh/nội dung quét. Vui lòng kiểm tra lại.",
      networkError: "Không thể kết nối máy chủ phân tích. Vui lòng thử lại.",
      imageErrors: {
        UNSUPPORTED_IMAGE_TYPE: "Chỉ hỗ trợ định dạng ảnh JPEG, PNG hoặc WebP.",
        FILE_TOO_LARGE_15MB: "Ảnh gốc vượt quá giới hạn an toàn 15MB.",
        CANVAS_UNAVAILABLE: "Trình duyệt không hỗ trợ xử lý ảnh Canvas 2D.",
        IMAGE_DECODE_FAILED: "Không thể đọc tệp ảnh này. Vui lòng thử ảnh khác.",
        COMPRESSED_EXCEEDS_600KB:
          "Ảnh sau nén vẫn lớn hơn 600KB. Vui lòng cắt gọn vùng tin nhắn cần kiểm tra.",
        GENERIC: "Lỗi xử lý ảnh tại trình duyệt.",
      },
      verdictEmptyTitle: "Chưa có kết quả phân tích",
      verdictEmptyBody:
        "Hãy chọn 1 trong 5 kịch bản Demo phía bên trái hoặc dán tin nhắn/ảnh chụp VietQR rồi bấm \"Kiểm tra an toàn ngay\".",
      verdictLabels: {
        ALLOW: "AN TOÀN · Cho phép chuyển mô phỏng",
        WARN: "THẬN TRỌNG · Cần kiểm tra lại",
        COOLING_OFF: "TẠM DỪNG 60 GIÂY · Nghi thao túng",
        BLOCK: "CHẶN KHẨN CẤP · Nguy cơ lừa đảo rất cao",
      },
      riskScoreLabel: "Điểm rủi ro",
      ocrContextHeading: "Ngữ cảnh AI đọc từ ảnh chụp (đã che PII)",
      ocrRecipientLabel: "Tên người nhận đọc được từ ảnh",
      explanationHeading: "Giải thích dễ hiểu cho người chuyển tiền",
      tacticsHeading: "Dấu hiệu kỹ thuật & thủ đoạn phát hiện",
      questionsHeading: "3 câu hỏi xác minh ngược (hãy tự hỏi trước khi chuyển)",
      questionsHint:
        "Đánh dấu từng câu sau khi bạn đã tự kiểm chứng độc lập:",
      iocsHeading: "Thực thể kỹ thuật đã ẩn danh PII",
      noIocs: "Chưa trích xuất được thực thể IOC riêng biệt.",
      tierBadgeHeading: "Minh bạch tầng xử lý",
      tierLabels: {
        tier2_primary: "Tầng 2 · Gemini Primary",
        tier2_fallback: "Tầng 2 · Gemini Fallback Flash-Lite",
        tier1_short_circuit: "Tầng 1 · Chặn tức thì theo Rule (< 50ms)",
        tier1_fallback: "Tầng 1 · Deterministic Fallback (HTTP 200)",
      },
      fallbackReasonLabel: "Trạng thái fallback",
      latencyLabel: "Độ trễ",
      persistedOk: "Đã lưu hồ sơ ẩn danh PII",
      persistedSkipped: "Chế độ stateless (chưa lưu DB)",
      escalateButton: "Báo cáo ca nghi ngờ lên Fraud Ops (/workspace)",
      escalatingButton: "Đang gửi hồ sơ...",
      escalatedDone: "Đã chuyển ca lên hàng đợi Fraud Ops (status: escalated)",
      escalateUnavailable:
        "Không thể gửi báo cáo ngay lúc này (DB chưa cấu hình hoặc chưa lưu ca).",
      escalateResolved: "Ca này đã được chuyên viên Fraud Ops đóng xử lý.",
      downloadDossier: "Tải Forensic Dossier (.json)",
      printDossier: "In / Lưu PDF hồ sơ",
      checkoutHeading: "Safe Checkout Sandbox · Giả lập chuyển khoản VietQR",
      checkoutSubheading:
        "Can thiệp trực tiếp tại bước cuối trước khi người dùng nhập PIN chuyển tiền.",
      checkoutRecipientLabel: "Tài khoản nhận giải mã từ VietQR",
      checkoutUnknownRecipient: "Chưa có dữ liệu VietQR hợp lệ",
      checkoutBankLabel: "Ngân hàng nhận",
      checkoutServiceLabel: "Hình thức chuyển (NAPAS)",
      checkoutServiceAccount: "Chuyển nhanh đến Tài khoản (QRIBFTTA)",
      checkoutServiceCard: "Chuyển nhanh đến Số thẻ (QRIBFTTC)",
      checkoutAccountLabel: "Số tài khoản / thẻ (hiển thị cục bộ)",
      checkoutRecipientNameLabel: "Tên chủ tài khoản / đơn vị",
      checkoutShowAccount: "Hiện số",
      checkoutHideAccount: "Ẩn số",
      checkoutNameMissingNote:
        "Mã VietQR cá nhân không nhúng Tag 59 tên người nhận — app ngân hàng sẽ tự tra cứu NAPAS khi quét.",
      checkoutAmountLabel: "Số tiền Checkout",
      checkoutQrAmountLabel: "Số tiền gài trong mã QR (Tag 54)",
      checkoutMismatchAlert:
        "CẢNH BÁO LỆCH TIỀN: Số tiền gài sẵn trong mã VietQR khác với số tiền bạn nhập ở màn hình thanh toán!",
      checkoutAllowButton: "Xác nhận chuyển thử (Sandbox)",
      checkoutWarnCheckbox:
        "Tôi đã gọi trực tiếp hoặc kiểm tra độc lập thông tin người nhận.",
      checkoutWarnButton: "Tiếp tục chuyển thử sau khi đã kiểm tra",
      checkoutCoolingBanner:
        "Đang kích hoạt Tạm dừng an toàn 60 giây để tránh quyết định vội vàng dưới áp lực tâm lý.",
      checkoutCoolingQuestionsHint:
        "Cần hết thời gian chờ và đánh dấu đủ 3 câu hỏi xác minh ngược bên trên.",
      checkoutCoolingButton: "Xác nhận chuyển thử (đã hết 60s & xác minh)",
      checkoutBlockBanner:
        "Nút chuyển tiền đã bị KHÓA CỨNG. Hãy dừng giao dịch và gọi ngay hotline chính thức của ngân hàng hoặc người thân.",
      checkoutBlockButton: "Đã khóa chuyển tiền vì rủi ro cao",
      checkoutConfirmedTitle: "Đã hoàn tất xác nhận mô phỏng (Sandbox)",
      checkoutConfirmedBody:
        "Đây chỉ là trạng thái mô phỏng giao diện an toàn — không có giao dịch tiền thật nào được thực hiện.",
    },
    workspace: {
      badge: "Surface 2 · Fintech Fraud Ops Workspace",
      title: "Hàng đợi ca Zero-Day, Entity Graph & Historical Backtest",
      subtitle:
        "Không gian vận hành giúp chuyên viên chống gian lận quan sát ca mới (đã ẩn danh PII), kiểm chứng tỷ lệ chặn nhầm trước khi duyệt luật chặn tức thì sang Surface 1.",
      skeletonNoticeTitle: "Trạng thái hiện tại: Slice 0 Walking Skeleton",
      skeletonNoticeBody:
        "Giao diện khung Surface 2 đã thông tuyến và hỗ trợ chuyển ngữ VI | EN. Hàng đợi ca ẩn danh PII, biểu đồ @xyflow/react và động cơ Historical Backtest sẽ được triển khai ở Slice 3.",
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
      sliceTag: "SLICE 2 · PRE-PAYMENT SHIELD LIVE",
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
      skeletonNoticeTitle: "Current Status: Slice 2 Pre-Payment Shield",
      skeletonNoticeBody:
        "Client-side self-hosted zxing-wasm QR decoding before < 600KB compression, Tier 1 Deterministic (< 50ms), and Tier 2 Gemini Circuit Breaker (HTTP 200) are live.",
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
        "Analyzes screenshots and text with bounded AbortController timeouts (8.5s primary -> 8s fallback -> Tier 1). Always returns HTTP 200 even during outages or missing API keys.",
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
    shield: {
      heroBadge: "Surface 1 · Pre-Payment Shield",
      heroTitle: "Inspect screenshots, links & VietQR before confirming transfer",
      heroSubtitle:
        "Decodes original VietQR payloads locally, spots fake police/shipper/task narratives, and enforces a Safe Checkout Sandbox before money leaves your account.",
      sandboxBanner:
        "Demo Sandbox Notice — Actions on this screen simulate pre-payment protection only; no real bank or e-wallet transfer is executed.",
      demoHeading: "5 One-Click VN Demo Scenarios",
      demoHint: "Pick a realistic scenario to auto-fill and test immediately:",
      uploadHeading: "Upload Chat / Receipt / VietQR Screenshot",
      uploadPrompt: "Choose screenshot (JPEG, PNG, WebP)",
      uploadRules:
        "Max 15MB original. Browser decodes QR via self-hosted zxing-wasm first, then compresses below 600KB.",
      uploadProcessing: "Decoding QR from original image and compressing...",
      uploadClear: "Remove image",
      qrFromOriginalOk: "VietQR decoded from original image",
      qrNotFoundInImage: "No QR found in image — proceeding with multimodal context",
      compressedBadge: "Compressed size",
      rawQrLabel: "Raw VietQR EMVCo Payload (auto-filled or pasted)",
      rawQrPlaceholder: "00020101021238...6304XXXX",
      chatTextLabel:
        "Chat message / call transcript (optional if already shown in screenshot)",
      chatTextPlaceholder:
        "Example: Shipper claims mistaken membership transfer and asks for 1,500,000 VND within 15 minutes...",
      urlLabel: "Attached suspicious links (comma or newline separated)",
      urlPlaceholder: "https://vneid-capnhat.top/vneid.apk",
      amountLabel: "Intended checkout transfer amount (VND)",
      amountPlaceholder: "150000",
      scanButton: "Run Safety Check",
      scanningButton: "Analyzing Tier 1 + AI...",
      resetButton: "Reset",
      emptyInputError:
        "Please upload an image, paste a message, enter a URL, or provide a VietQR payload.",
      rateLimitError:
        "Too many scan requests (15/min limit). Please retry in {seconds} seconds.",
      imageTooLargeServerError:
        "Uploaded image exceeds server payload limit. Please use a smaller screenshot (< 600KB).",
      badRequestError:
        "Invalid scan request payload or missing image/text evidence. Please check and retry.",
      networkError: "Unable to reach the analysis endpoint. Please retry.",
      imageErrors: {
        UNSUPPORTED_IMAGE_TYPE: "Only JPEG, PNG, and WebP images are supported.",
        FILE_TOO_LARGE_15MB: "Original image exceeds the 15MB client safety cap.",
        CANVAS_UNAVAILABLE: "Canvas 2D context is unavailable in this browser.",
        IMAGE_DECODE_FAILED: "Could not decode this image file.",
        COMPRESSED_EXCEEDS_600KB:
          "Compressed image still exceeds 600KB. Please crop closer to the message.",
        GENERIC: "Failed to prepare image in browser.",
      },
      verdictEmptyTitle: "Ready for pre-payment inspection",
      verdictEmptyBody:
        "Choose one of the 5 VN demo scenarios on the left or provide your own chat/QR evidence, then click \"Run Safety Check\".",
      verdictLabels: {
        ALLOW: "ALLOW · Safe to Simulate Transfer",
        WARN: "WARN · Verify Recipient First",
        COOLING_OFF: "COOLING-OFF 60s · High Pressure Detected",
        BLOCK: "BLOCK · Stop Transfer Immediately",
      },
      riskScoreLabel: "Risk Score",
      ocrContextHeading: "AI OCR context from screenshot (PII-masked)",
      ocrRecipientLabel: "Recipient name read from image",
      explanationHeading: "Plain-language explanation",
      tacticsHeading: "Technical & manipulation signals",
      questionsHeading: "3 Reverse-Verification Questions",
      questionsHint:
        "Check off each item after independently confirming outside the chat:",
      iocsHeading: "PII-Masked IOC Entities",
      noIocs: "No structured IOC entities extracted.",
      tierBadgeHeading: "Execution Transparency",
      tierLabels: {
        tier2_primary: "Tier 2 · Gemini Primary",
        tier2_fallback: "Tier 2 · Gemini Fallback Flash-Lite",
        tier1_short_circuit: "Tier 1 · Active Rule Short-Circuit (< 50ms)",
        tier1_fallback: "Tier 1 · Deterministic Fallback (HTTP 200)",
      },
      fallbackReasonLabel: "Fallback state",
      latencyLabel: "Latency",
      persistedOk: "Saved PII-masked case",
      persistedSkipped: "Stateless mode (DB unconfigured)",
      escalateButton: "Escalate Case to Fraud Ops (/workspace)",
      escalatingButton: "Escalating...",
      escalatedDone: "Case escalated to Fraud Ops queue (status: escalated)",
      escalateUnavailable:
        "Cannot escalate right now (DB unconfigured or case not persisted).",
      escalateResolved: "This case has already been resolved by Fraud Ops.",
      downloadDossier: "Download Forensic Dossier (.json)",
      printDossier: "Print / Save PDF",
      checkoutHeading: "Safe Checkout Sandbox · VietQR Transfer Simulator",
      checkoutSubheading:
        "Intervenes right before transfer confirmation inside the payment flow.",
      checkoutRecipientLabel: "Decoded VietQR Recipient",
      checkoutUnknownRecipient: "No valid VietQR recipient decoded",
      checkoutBankLabel: "Recipient bank",
      checkoutServiceLabel: "Transfer rail (NAPAS)",
      checkoutServiceAccount: "Fast Transfer to Account (QRIBFTTA)",
      checkoutServiceCard: "Fast Transfer to Card (QRIBFTTC)",
      checkoutAccountLabel: "Account / Card number (local preview only)",
      checkoutRecipientNameLabel: "Account holder / merchant name",
      checkoutShowAccount: "Show",
      checkoutHideAccount: "Hide",
      checkoutNameMissingNote:
        "Personal VietQR codes omit Tag 59 holder name — your banking app resolves it live via NAPAS.",
      checkoutAmountLabel: "Checkout Amount",
      checkoutQrAmountLabel: "Embedded QR Amount (Tag 54)",
      checkoutMismatchAlert:
        "AMOUNT MISMATCH: The amount embedded in VietQR differs from your checkout amount!",
      checkoutAllowButton: "Confirm Simulated Transfer",
      checkoutWarnCheckbox:
        "I have independently verified the recipient outside the chat.",
      checkoutWarnButton: "Proceed With Simulated Transfer",
      checkoutCoolingBanner:
        "60-second Cooling-Off active to interrupt urgency pressure.",
      checkoutCoolingQuestionsHint:
        "Wait for the countdown and check all 3 reverse-verification questions above.",
      checkoutCoolingButton: "Confirm Simulated Transfer (Verified)",
      checkoutBlockBanner:
        "Transfer button is HARD-LOCKED. Stop immediately and call your bank's official hotline.",
      checkoutBlockButton: "Transfer Blocked Due to High Scam Risk",
      checkoutConfirmedTitle: "Simulated Transfer Confirmed (Sandbox)",
      checkoutConfirmedBody:
        "This is a UI sandbox confirmation only — zero real money was transferred.",
    },
    workspace: {
      badge: "Surface 2 · Fintech Fraud Ops Workspace",
      title: "Zero-Day Case Queue, Entity Graph & Historical Backtest",
      subtitle:
        "Operational workspace enabling fraud analysts to inspect PII-masked cases, measure false-positive impact on historical transactions, and push live blocking rules to Surface 1.",
      skeletonNoticeTitle: "Current Status: Slice 0 Walking Skeleton",
      skeletonNoticeBody:
        "Surface 2 routing and VI | EN switching are active. The PII-masked case queue, @xyflow/react entity graph, and Historical Backtest engine will be implemented in Slice 3.",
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
      sliceTag: "SLICE 2 · PRE-PAYMENT SHIELD LIVE",
      notImplemented: "Scheduled for upcoming slices",
    },
  },
};
