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
    easyReadLabel: string;
    easyReadTitle: string;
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
    streamAnalyzingAi: string;
    streamSlowAi: string;
    aiLiftElevated: string;
    aiLiftImageFloor: string;
    aiLiftShortCircuit: string;
    aiLiftAligned: string;
    aiLiftTier1Only: string;
    speakResultBtn: string;
    stopSpeakingBtn: string;
    similarScriptsHeading: string;
    similarScriptsMatchBadge: string;
    technicalDetailsSummary: string;
    actionCard: {
      heading: string;
      BLOCK: {
        badge: string;
        step1: string;
        step2: string;
        step3: string;
        step4: string;
      };
      COOLING_OFF: {
        badge: string;
        step1: string;
        step2: string;
        step3: string;
        step4: string;
      };
      WARN: {
        badge: string;
        step1: string;
        step2: string;
        step3: string;
      };
      ALLOW: {
        badge: string;
        step1: string;
        step2: string;
        step3: string;
      };
    };
    iocReputationHeading: string;
    iocReputationItem: string;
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
    loadingSession: string;
    signInTitle: string;
    signInBody: string;
    signInPasscodeLabel: string;
    signInPasscodePlaceholder: string;
    signInButton: string;
    signInButtonWithPasscode: string;
    signingInButton: string;
    signOutButton: string;
    sessionActiveLabel: string;
    refreshButton: string;
    pauseSyncButton: string;
    resumeSyncButton: string;
    syncLive: string;
    syncPaused: string;
    syncIdlePaused: string;
    syncHidden: string;
    lastSyncedLabel: string;
    seedButton: string;
    seedingButton: string;
    seedSuccess: string;
    seedBannerTitle: string;
    seedBannerBody: string;
    approveSuccessTitle: string;
    approveSuccessBody: string;
    jumpToSurface1Button: string;
    statEscalated: string;
    statOpen: string;
    statHubIocs: string;
    statActiveRules: string;
    statHistoricalTx: string;
    opsTabCases: string;
    opsTabRules: string;
    backtestTabResults: string;
    backtestTabCustom: string;
    queueTitle: string;
    queueSearchPlaceholder: string;
    queueFilterAll: string;
    queueFilterEscalated: string;
    queueFilterOpen: string;
    queueFilterResolved: string;
    queueVerdictFilterAll: string;
    queueColStatus: string;
    queueColRisk: string;
    queueColCaseSummary: string;
    queueColIocs: string;
    queueColTime: string;
    queueColActions: string;
    queueActionBacktestShort: string;
    queueActionResolveShort: string;
    queueEmpty: string;
    queueProposeButton: string;
    queueResolveButton: string;
    queueResolvedBadge: string;
    queueSelectHint: string;
    queueStatusLabels: {
      open: string;
      escalated: string;
      resolved: string;
    };
    graphTitle: string;
    graphSubtitle: string;
    graphHubBadge: string;
    graphCampaignsHeading: string;
    graphCampaignCasesLabel: string;
    graphCampaignAvgScoreLabel: string;
    graphCampaignPivotLabel: string;
    graphCampaignBacktestBtn: string;
    graphEmpty: string;
    graphInspectorHeading: string;
    graphInspectorEmpty: string;
    graphInspectorCaseTitle: string;
    graphInspectorIocTitle: string;
    graphInspectorLinkedCases: string;
    graphInspectorProposeBtn: string;
    graphInspectorBacktestIocBtn: string;
    backtestHeading: string;
    backtestSubtitle: string;
    backtestRunCustomBtn: string;
    backtestRunning: string;
    backtestNoCandidates: string;
    backtestRecommendedBadge: string;
    backtestZeroDayBadge: string;
    backtestCleanCaseWarningTitle: string;
    backtestCleanCaseWarningBody: string;
    backtestCustomHeading: string;
    backtestPatternTypeLabel: string;
    backtestPatternValueLabel: string;
    backtestPatternValuePlaceholder: string;
    backtestActionLabel: string;
    backtestRuleNameLabel: string;
    backtestRuleNamePlaceholder: string;
    backtestMetricNewScams: string;
    backtestMetricCaught: string;
    backtestMetricFalsePositives: string;
    backtestMetricFpr: string;
    backtestMetricPrecision: string;
    backtestMetricRecall: string;
    backtestCleanRefsLabel: string;
    backtestHighFprWarning: string;
    backtestConfirmHighFprLabel: string;
    backtestApproveButton: string;
    backtestApprovingButton: string;
    backtestAdvisoryAi: string;
    backtestAdvisoryDet: string;
    rulesTableHeading: string;
    rulesSearchPlaceholder: string;
    rulesFilterAll: string;
    rulesColStatus: string;
    rulesColTypeAction: string;
    rulesColNamePattern: string;
    rulesColBacktest: string;
    rulesColActions: string;
    rulesTableEmpty: string;
    rulesStatusLabels: {
      active: string;
      draft: string;
      archived: string;
    };
    rulesApproveDraftButton: string;
    rulesArchiveButton: string;
    rulesBacktestRowButton: string;
    campaignBrief: {
      triggerBtn: string;
      drawerTitle: string;
      reviewWarning: string;
      tabVi: string;
      tabEn: string;
      closeBtn: string;
      loading: string;
      retryBtn: string;
      tierLabel: string;
      tierAiLabel: string;
      tierDetLabel: string;
      modelLabel: string;
      deterministicModel: string;
      latencyLabel: string;
      factsHeading: string;
      factCases: string;
      factAvgRisk: string;
      factWindow: string;
      factVerdicts: string;
      factPivotIocs: string;
      factTopPatterns: string;
      factNone: string;
      tacticHeading: string;
      actionsHeading: string;
      customerAlertHeading: string;
      regulatorNoteHeading: string;
      copyBtn: string;
      copiedBtn: string;
      errorUnauthorized: string;
      errorForbidden: string;
      errorNotFound: string;
      errorRateLimited: string;
      errorGeneric: string;
    };
    errors: {
      unauthorized: string;
      invalidPasscode: string;
      passcodeUnconfigured: string;
      network: string;
      validation: string;
      highFprGuard: string;
      shortKeyword: string;
        ruleUnsafe: string;
      rateLimited: string;
    };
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
      easyReadLabel: "Dễ đọc",
      easyReadTitle: "Bật hoặc tắt chế độ chữ lớn, nút bấm rộng dễ nhìn",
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
        "Ảnh gốc <= 15MB. Trình duyệt giải mã QR bằng zxing-wasm tự chủ trước khi nén xuống < 600KB. Ảnh đã nén và nội dung bạn nhập được gửi tới Google Gemini để phân tích. Theo NĐ 13/2023/NĐ-CP: không lưu ảnh gốc lên máy chủ; CCCD/SĐT/STK/email được ẩn danh trước khi ghi.",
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
      streamAnalyzingAi:
        "Đã xong Luật tĩnh (< 50ms) — AI đang đọc kỹ ngữ cảnh & ảnh...",
      streamSlowAi:
        "AI đang phân tích kỹ ảnh chụp, vui lòng chờ thêm vài giây...",
      aiLiftElevated:
        "Luật tĩnh: {tier1Verdict} {tier1Score} → Gemini AI nâng lên: {finalVerdict} {finalScore}",
      aiLiftImageFloor:
        "Luật tĩnh: {tier1Verdict} {tier1Score} → Sàn an toàn ảnh chụp: {finalVerdict} {finalScore}",
      aiLiftShortCircuit:
        "Chặn tức thì theo Rule Tầng 1: {finalVerdict} {finalScore} (< 50ms)",
      aiLiftAligned:
        "Giữ mức bảo vệ sau kiểm tra AI: {finalVerdict} {finalScore}",
      aiLiftTier1Only:
        "Kết quả Luật tĩnh Tầng 1: {finalVerdict} {finalScore}",
      speakResultBtn: "Đọc kết quả",
      stopSpeakingBtn: "Dừng đọc",
      similarScriptsHeading: "Giống kịch bản đã cảnh báo",
      similarScriptsMatchBadge: "Tương đồng {pct}%",
      technicalDetailsSummary:
        "Chi tiết thực thể kỹ thuật & độ trễ xử lý (bấm để mở)",
      actionCard: {
        heading: "Việc cần làm ngay",
        BLOCK: {
          badge: "DỪNG CHUYỂN TIỀN NGAY",
          step1: "1. Dừng chuyển tiền ngay lập tức, tuyệt đối không nhập mã PIN hay OTP.",
          step2: "2. Ngắt ngay cuộc gọi, cuộc gọi video hoặc đoạn chat đang thúc giục bạn.",
          step3: "3. Tự gọi hotline in trên mặt sau thẻ hoặc mở trực tiếp ứng dụng ngân hàng chính thức để kiểm tra.",
          step4: "4. Lưu lại ảnh chụp màn hình tin nhắn và mã QR để đối chiếu hoặc trình báo cơ quan chức năng.",
        },
        COOLING_OFF: {
          badge: "TẠM DỪNG 60 GIÂY ĐỂ KIỂM CHỨNG",
          step1: "1. Đặt điện thoại xuống 60 giây — kẻ gian luôn tạo áp lực gấp gáp để bạn không kịp suy nghĩ.",
          step2: "2. Tự gọi điện thông thường cho người thân hoặc đơn vị liên quan theo số bạn đã lưu sẵn từ trước.",
          step3: "3. Không bấm vào liên kết lạ, không cài tệp ngoài kho ứng dụng và không chia sẻ màn hình.",
          step4: "4. Chỉ quyết định sau khi đã tự xác minh độc lập đủ 3 câu hỏi kiểm chứng bên dưới.",
        },
        WARN: {
          badge: "KIỂM TRA LẠI TRƯỚC KHI CHUYỂN",
          step1: "1. Đối chiếu kỹ tên chủ tài khoản nhận tiền trên màn hình ngân hàng với người bạn định chuyển.",
          step2: "2. Kiểm tra lại số tiền hiển thị xem có khớp thỏa thuận hay bị mã QR gài sẵn mức cao hơn.",
          step3: "3. Nếu đối phương đổi số tài khoản hoặc gửi đường dẫn lạ vào phút chót, hãy gọi xác nhận qua kênh độc lập.",
        },
        ALLOW: {
          badge: "CÓ THỂ TIẾP TỤC · GIỮ THÓI QUEN AN TOÀN",
          step1: "1. Kiểm tra lần cuối tên người nhận và số tiền trên ứng dụng ngân hàng chính thức trước khi xác nhận.",
          step2: "2. Không cung cấp mã OTP hoặc mật khẩu đăng nhập ngân hàng cho bất kỳ ai trong mọi tình huống.",
          step3: "3. Nếu cuộc trò chuyện bất ngờ chuyển sang hối thúc gấp hoặc gửi thêm liên kết lạ, hãy quét kiểm tra lại.",
        },
      },
      iocReputationHeading: "Cảnh báo lịch sử thực thể (30 ngày qua)",
      iocReputationItem:
        "Thực thể {entity} đã xuất hiện trong {count} ca cảnh báo khác trong 30 ngày qua",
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
      skeletonNoticeTitle: "Trạng thái hiện tại: Slice 3 Fraud Ops Live",
      skeletonNoticeBody:
        "Hàng đợi ca ẩn danh PII, biểu đồ @xyflow/react và động cơ Historical Backtest đã kết nối trực tiếp PostgreSQL (Zero RAM Cache).",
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
      loadingSession: "Đang kiểm tra phiên Ops...",
      signInTitle: "Yêu cầu xác thực phiên Chuyên viên Fraud Ops",
      signInBody:
        "Phiên Demo dùng cookie HttpOnly ký HMAC-SHA256 nhằm bảo vệ danh sách luật chặn và hạn chế truy vấn thừa lên Neon Postgres.",
      signInPasscodeLabel: "Mã truy cập Fraud Ops (Passcode)",
      signInPasscodePlaceholder: "Nhập mã truy cập Ops...",
      signInButton: "Đăng nhập Chuyên viên Demo (1-Click)",
      signInButtonWithPasscode: "Xác thực & Vào Fraud Ops",
      signingInButton: "Đang tạo phiên HMAC...",
      signOutButton: "Đăng xuất",
      sessionActiveLabel: "Phiên Ops",
      refreshButton: "Làm mới ngay",
      pauseSyncButton: "Tạm dừng đồng bộ",
      resumeSyncButton: "Tiếp tục đồng bộ",
      syncLive: "Đang đồng bộ 5s (tab đang mở)",
      syncPaused: "Đã tạm dừng polling thủ công",
      syncIdlePaused: "Đã tự dừng polling sau 10 phút không thao tác (Neon Guard)",
      syncHidden: "Tạm ngưng khi tab bị ẩn (Neon Guard)",
      lastSyncedLabel: "Cập nhật lúc",
      seedButton: "Nạp Seed (65 GD + 3 Rule)",
      seedingButton: "Đang nạp Seed...",
      seedSuccess: "Đã nạp sẵn dữ liệu lịch sử & quy tắc mẫu (idempotent).",
      seedBannerTitle: "Chưa có tập giao dịch lịch sử để chạy Historical Backtest",
      seedBannerBody:
        "Bấm nạp nhanh 65 giao dịch đã ẩn danh PII (50 sạch + 15 lừa đảo 5 kịch bản VN) và 3 rule mẫu để đo tỷ lệ chặn nhầm trước khi Approve.",
      approveSuccessTitle: "Đã kích hoạt Rule LIVE trên PostgreSQL",
      approveSuccessBody:
        "Quy tắc vừa duyệt đã có hiệu lực chặn tức thì (< 50ms) ở Tầng 1 của Surface 1 (Zero RAM Cache).",
      jumpToSurface1Button: "Chuyển ngay về Surface 1 (/) kiểm chứng chặn",
      statEscalated: "Ca Escalated",
      statOpen: "Ca Open",
      statHubIocs: "Hub IOC (>= 2 ca)",
      statActiveRules: "Rule đang hiệu lực",
      statHistoricalTx: "GD lịch sử Backtest",
      opsTabCases: "Hàng đợi Zero-Day Cases",
      opsTabRules: "Quản trị Fraud Rules Live",
      backtestTabResults: "Đề xuất & Historical Backtest",
      backtestTabCustom: "Mô phỏng Rule tùy chỉnh",
      queueTitle: "Hàng đợi Zero-Day Cases (Ẩn danh PII)",
      queueSearchPlaceholder: "Tìm #id, tóm tắt hoặc IOC (STK/SĐT/Domain)...",
      queueFilterAll: "Tất cả",
      queueFilterEscalated: "Escalated",
      queueFilterOpen: "Open",
      queueFilterResolved: "Resolved",
      queueVerdictFilterAll: "Mọi mức (Verdict)",
      queueColStatus: "Trạng thái",
      queueColRisk: "Mức rủi ro",
      queueColCaseSummary: "Ca & Tóm tắt (ẩn PII)",
      queueColIocs: "IOCs",
      queueColTime: "Giờ",
      queueColActions: "Thao tác",
      queueActionBacktestShort: "Backtest",
      queueActionResolveShort: "Đóng ca",
      queueEmpty:
        "Chưa có ca nào trong bộ lọc này. Hãy quét thử và bấm Escalate từ Surface 1 (/).",
      queueProposeButton: "Đề xuất Rule & Backtest",
      queueResolveButton: "Đánh dấu Resolved",
      queueResolvedBadge: "Đã đóng",
      queueSelectHint: "Chọn một ca bên dưới để trích xuất IOC và chạy Historical Backtest:",
      queueStatusLabels: {
        open: "OPEN",
        escalated: "ESCALATED",
        resolved: "RESOLVED",
      },
      graphTitle: "Fraud Entity Graph (@xyflow/react)",
      graphSubtitle:
        "Liên kết Case <-> IOC đã ẩn danh PII. Các nút Hub định danh cao (STK/SĐT/Domain) nối từ 2 ca trở lên được tách thành cụm chiến dịch.",
      graphHubBadge: "HUB",
      graphCampaignsHeading: "Cụm chiến dịch lừa đảo phát hiện tự động (BFS)",
      graphCampaignCasesLabel: "ca",
      graphCampaignAvgScoreLabel: "TB Risk",
      graphCampaignPivotLabel: "Nút trung tâm",
      graphCampaignBacktestBtn: "Backtest nút trung tâm",
      graphEmpty: "Chưa có nút đồ thị nào. Hãy nạp ca từ Surface 1 để xem mạng lưới IOC.",
      graphInspectorHeading: "Inspector nút đang chọn",
      graphInspectorEmpty: "Nhấp vào 1 nút Case hoặc IOC trên đồ thị để xem chi tiết.",
      graphInspectorCaseTitle: "Chi tiết Scan Case (PII-Masked)",
      graphInspectorIocTitle: "Chi tiết Thực thể IOC",
      graphInspectorLinkedCases: "Số ca liên kết",
      graphInspectorProposeBtn: "Phân tích & Backtest ca này",
      graphInspectorBacktestIocBtn: "Đưa IOC sang Custom Backtest",
      backtestHeading: "Đề xuất Rule + Historical Transaction Backtest",
      backtestSubtitle:
        "Mô phỏng tác động của rule ứng viên trên toàn bộ kho giao dịch lịch sử trước khi đẩy Live.",
      backtestRunCustomBtn: "Chạy Backtest thử nghiệm",
      backtestRunning: "Đang mô phỏng Historical Backtest...",
      backtestNoCandidates:
        "Chọn một ca từ Hàng đợi bên trái hoặc nhập Rule tùy chỉnh bên dưới để chạy mô phỏng Backtest.",
      backtestRecommendedBadge: "Khuyến nghị 0% FPR",
      backtestZeroDayBadge: "Zero-Day đích danh · 0% FPR",
      backtestCleanCaseWarningTitle:
        "Cảnh báo: Ca gốc đang được đánh giá ALLOW (rủi ro thấp)",
      backtestCleanCaseWarningBody:
        "Hệ thống KHÔNG tự khuyến nghị chặn các thực thể từ giao dịch sạch. Hãy xác minh thủ công thật kỹ trước khi bấm Approve.",
      backtestCustomHeading: "Mô phỏng Rule tùy chỉnh (so sánh rule hẹp vs bank_bin)",
      backtestPatternTypeLabel: "Loại mẫu (Pattern Type)",
      backtestPatternValueLabel: "Giá trị khớp (Pattern Value)",
      backtestPatternValuePlaceholder: "Ví dụ: 970422 hoặc huy the hoi vien",
      backtestActionLabel: "Hành động",
      backtestRuleNameLabel: "Tên Rule hiển thị",
      backtestRuleNamePlaceholder: "Mô tả ngắn mục tiêu rule...",
      backtestMetricNewScams: "Ca lừa đảo bắt thêm",
      backtestMetricCaught: "Tổng ca Scam bắt được",
      backtestMetricFalsePositives: "Chặn nhầm GD sạch",
      backtestMetricFpr: "Tỷ lệ False Positive",
      backtestMetricPrecision: "Precision",
      backtestMetricRecall: "Recall",
      backtestCleanRefsLabel: "Mã giao dịch sạch bị chặn nhầm",
      backtestHighFprWarning:
        "CẢNH BÁO CHẶN NHẦM: Rule này đang chặn giao dịch sạch trong tập lịch sử. Bạn phải xác nhận rõ trước khi đẩy Live.",
      backtestConfirmHighFprLabel:
        "Tôi đã xem danh sách giao dịch sạch bị ảnh hưởng và xác nhận vẫn muốn Approve rule này dù có chặn nhầm.",
      backtestApproveButton: "Approve & Đẩy Live sang Surface 1",
      backtestApprovingButton: "Đang xác thực & lưu...",
      backtestAdvisoryAi: "Nhận xét Gemini Flash-Lite",
      backtestAdvisoryDet: "Đánh giá Deterministic",
      rulesTableHeading: "Quản trị vòng đời Fraud Rules (Postgres Live)",
      rulesSearchPlaceholder: "Tìm tên rule, pattern hoặc loại...",
      rulesFilterAll: "Tất cả",
      rulesColStatus: "Trạng thái",
      rulesColTypeAction: "Loại & Hành động",
      rulesColNamePattern: "Tên Rule & Mẫu IOC",
      rulesColBacktest: "Backtest (+Scam / FPR)",
      rulesColActions: "Thao tác",
      rulesTableEmpty: "Chưa có rule nào trong Postgres. Hãy bấm Seed để nạp 3 rule mẫu.",
      rulesStatusLabels: {
        active: "ACTIVE",
        draft: "DRAFT",
        archived: "ARCHIVED",
      },
      rulesApproveDraftButton: "Approve Live",
      rulesArchiveButton: "Archive",
      rulesBacktestRowButton: "Backtest",
      campaignBrief: {
        triggerBtn: "Brief AI",
        drawerTitle: "Hồ sơ phân tích chiến dịch (Campaign Brief Copilot)",
        reviewWarning: "AI soạn, cần chuyên viên duyệt trước khi phát hành",
        tabVi: "VI · Tiếng Việt",
        tabEn: "EN · Tiếng Anh",
        closeBtn: "Đóng",
        loading: "Đang tổng hợp số liệu xác thực từ DB và soạn Brief...",
        retryBtn: "Thử lại",
        tierLabel: "Tầng tổng hợp",
        tierAiLabel: "Gemini Flash-Lite",
        tierDetLabel: "Mẫu tất định (Fallback)",
        modelLabel: "Model",
        deterministicModel: "deterministic-v1",
        latencyLabel: "Độ trễ",
        factsHeading: "Bảng số liệu xác thực từ máy chủ (Server-Verified Facts)",
        factCases: "Số ca hợp lệ",
        factAvgRisk: "Điểm rủi ro TB",
        factWindow: "Khung thời gian (UTC)",
        factVerdicts: "Phân bổ Verdict",
        factPivotIocs: "IOC trung tâm (đã mask PII)",
        factTopPatterns: "Mẫu hành vi nổi bật",
        factNone: "Chưa ghi nhận",
        tacticHeading: "Tóm tắt thủ đoạn chiến dịch",
        actionsHeading: "3 khuyến nghị hành động vận hành",
        customerAlertHeading: "Thông báo khách hàng (0 PII · <= 280 ký tự)",
        regulatorNoteHeading: "Bản nháp báo cáo rà soát (<= 600 ký tự)",
        copyBtn: "Copy",
        copiedBtn: "Đã copy",
        errorUnauthorized:
          "Phiên chuyên viên đã hết hạn (401). Vui lòng đăng nhập lại.",
        errorForbidden:
          "Yêu cầu bị từ chối bởi Origin Guard (403).",
        errorNotFound:
          "Không tìm thấy ca hợp lệ trong cơ sở dữ liệu (404).",
        errorRateLimited:
          "Đã chạm giới hạn tạo Brief (10 lần/phút). Vui lòng chờ ít giây rồi thử lại.",
        errorGeneric:
          "Không thể tạo Campaign Brief lúc này. Vui lòng thử lại.",
      },
      errors: {
        unauthorized: "Phiên chuyên viên chưa kích hoạt hoặc đã hết hạn. Vui lòng đăng nhập lại.",
        invalidPasscode: "Mã truy cập Fraud Ops không đúng hoặc thiếu. Vui lòng kiểm tra lại.",
        passcodeUnconfigured:
          "Server production chưa cấu hình OPS_ACCESS_CODE hoặc secret phiên (fail-closed 503).",
        network: "Không thể kết nối API Fraud Ops. Vui lòng thử lại.",
        validation: "Giá trị rule không hợp lệ (ví dụ HMAC phải đúng 64 ký tự hex, BIN 6 chữ số).",
        highFprGuard:
          "Server từ chối Approve vì rule này đang chặn nhầm giao dịch sạch trong tập lịch sử. Hãy tick xác nhận nếu bạn thực sự muốn kích hoạt.",
        ruleUnsafe:
          "Rule bị từ chối vì quá rộng hoặc trùng tên miền chính thức (ví dụ đuôi com.vn, từ khóa 'shop', cả một ngân hàng/BIN, hoặc nhóm heuristic không thể áp dụng). Hãy chọn thực thể cụ thể hơn.",
        shortKeyword: "Từ khóa qr_purpose_keyword / domain_keyword phải dài tối thiểu 4 ký tự.",
        rateLimited: "Thao tác quá nhanh. Vui lòng chờ vài giây rồi thử lại.",
      },
    },
    status: {
      sliceTag: "DUAL-SURFACE · LIVE DEMO",
      notImplemented: "Đã kích hoạt ở Slice 3",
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
      easyReadLabel: "Easy Read",
      easyReadTitle: "Toggle larger text and touch-friendly buttons",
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
        "Max 15MB original. Browser decodes QR via self-hosted zxing-wasm first, then compresses below 600KB. The compressed image and the text you enter are sent to Google Gemini for analysis. Privacy (Decree 13/2023): raw screenshots are never stored; CCCD/phone/account numbers/e-mails are masked before logging.",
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
      streamAnalyzingAi:
        "Static rules complete (< 50ms) — AI is reading context & screenshot...",
      streamSlowAi:
        "AI is carefully analyzing the screenshot, please wait a few more seconds...",
      aiLiftElevated:
        "Static rules: {tier1Verdict} {tier1Score} → Gemini AI elevated to: {finalVerdict} {finalScore}",
      aiLiftImageFloor:
        "Static rules: {tier1Verdict} {tier1Score} → Screenshot safety floor: {finalVerdict} {finalScore}",
      aiLiftShortCircuit:
        "Tier 1 Active Rule Short-Circuit: {finalVerdict} {finalScore} (< 50ms)",
      aiLiftAligned:
        "Verified after AI context check: {finalVerdict} {finalScore}",
      aiLiftTier1Only:
        "Tier 1 Static Rules Result: {finalVerdict} {finalScore}",
      speakResultBtn: "Read aloud",
      stopSpeakingBtn: "Stop reading",
      similarScriptsHeading: "Matches Known Scam Scripts",
      similarScriptsMatchBadge: "{pct}% match",
      technicalDetailsSummary:
        "Technical IOCs & execution latency (click to expand)",
      actionCard: {
        heading: "Immediate Action Checklist",
        BLOCK: {
          badge: "STOP TRANSFER IMMEDIATELY",
          step1: "1. Stop the transfer immediately — do not enter your PIN or OTP.",
          step2: "2. Hang up the call, video call, or chat pressuring you right now.",
          step3: "3. Call the official hotline printed on the back of your bank card or inside your official banking app.",
          step4: "4. Save screenshots of the chat and QR code for verification or reporting to authorities.",
        },
        COOLING_OFF: {
          badge: "PAUSE 60 SECONDS TO VERIFY",
          step1: "1. Step back for 60 seconds — scammers manufacture urgency so you cannot verify calmly.",
          step2: "2. Place a standard phone call to your family member or institution using a number you saved previously.",
          step3: "3. Never open untrusted links, sideload apps, or turn on screen sharing during a call.",
          step4: "4. Proceed only after independently confirming all 3 reverse-verification questions below.",
        },
        WARN: {
          badge: "DOUBLE-CHECK BEFORE PAYING",
          step1: "1. Verify that the account holder name shown in your banking app matches the intended recipient.",
          step2: "2. Check that the payment amount matches what you agreed and was not pre-filled higher by the QR code.",
          step3: "3. If the sender changed bank accounts at the last minute or sent an unfamiliar link, confirm via an independent channel.",
        },
        ALLOW: {
          badge: "SAFE TO PROCEED · STAY VIGILANT",
          step1: "1. Perform a final check on recipient name and transfer amount inside your official banking app.",
          step2: "2. Never share OTP codes or banking passwords with anyone under any circumstance.",
          step3: "3. Re-scan immediately if the conversation suddenly introduces urgency or unfamiliar links.",
        },
      },
      iocReputationHeading: "Entity Reputation Alert (Past 30 Days)",
      iocReputationItem:
        "Entity {entity} has appeared in {count} other high-risk alert case(s) in the past 30 days",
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
      skeletonNoticeTitle: "Current Status: Slice 3 Fraud Ops Live",
      skeletonNoticeBody:
        "The PII-masked case queue, @xyflow/react entity graph, and Historical Backtest engine are live on PostgreSQL with Zero Server-RAM Cache.",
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
      loadingSession: "Checking Ops session...",
      signInTitle: "Fraud Ops Analyst Session Required",
      signInBody:
        "Demo sign-in issues an HMAC-SHA256 HttpOnly cookie to protect active rule disclosures and shield Neon Postgres from unauthenticated bots.",
      signInPasscodeLabel: "Fraud Ops Access Code (Passcode)",
      signInPasscodePlaceholder: "Enter Ops passcode...",
      signInButton: "Sign In Demo Analyst (1-Click)",
      signInButtonWithPasscode: "Verify & Enter Fraud Ops",
      signingInButton: "Signing HMAC session...",
      signOutButton: "Sign out",
      sessionActiveLabel: "Ops Session",
      refreshButton: "Refresh now",
      pauseSyncButton: "Pause sync",
      resumeSyncButton: "Resume sync",
      syncLive: "Live 5s polling (visible tab)",
      syncPaused: "Polling paused manually",
      syncIdlePaused: "Polling auto-paused after 10m inactivity (Neon Guard)",
      syncHidden: "Polling suspended while tab is hidden (Neon Guard)",
      lastSyncedLabel: "Last synced",
      seedButton: "Seed Sample Data (65 Txs + 3 Rules)",
      seedingButton: "Seeding database...",
      seedSuccess: "Idempotently seeded 65 historical transactions and 3 starter rules.",
      seedBannerTitle: "Historical corpus is empty — Seed data required for Backtest",
      seedBannerBody:
        "Click once to load 65 anonymized historical transactions (50 clean + 15 scams across 5 VN categories) and 3 sample rules to measure FPR safely.",
      approveSuccessTitle: "Fraud Rule Activated LIVE in PostgreSQL",
      approveSuccessBody:
        "Your newly approved rule is active immediately across all Surface 1 scans (< 50ms Tier 1 enforcement, Zero RAM Cache).",
      jumpToSurface1Button: "Open Surface 1 (/) to Verify Live Block",
      statEscalated: "Escalated Cases",
      statOpen: "Open Cases",
      statHubIocs: "Hub IOCs (degree >= 2)",
      statActiveRules: "Active Rules",
      statHistoricalTx: "Historical Corpus",
      opsTabCases: "Zero-Day Case Queue",
      opsTabRules: "Live Fraud Rules",
      backtestTabResults: "Proposal & Historical Backtest",
      backtestTabCustom: "Custom Rule Simulator",
      queueTitle: "Zero-Day Case Queue (PII-Masked)",
      queueSearchPlaceholder: "Search #id, summary, or IOC...",
      queueFilterAll: "All",
      queueFilterEscalated: "Escalated",
      queueFilterOpen: "Open",
      queueFilterResolved: "Resolved",
      queueVerdictFilterAll: "All Verdicts",
      queueColStatus: "Status",
      queueColRisk: "Risk",
      queueColCaseSummary: "Case & Summary (PII-Masked)",
      queueColIocs: "IOCs",
      queueColTime: "Time",
      queueColActions: "Actions",
      queueActionBacktestShort: "Backtest",
      queueActionResolveShort: "Resolve",
      queueEmpty:
        "No cases match this filter yet. Run a scan and escalate a suspicious case from Surface 1 (/).",
      queueProposeButton: "Propose Rule & Backtest",
      queueResolveButton: "Mark Resolved",
      queueResolvedBadge: "Resolved",
      queueSelectHint: "Select a case to extract deterministic IOCs and run Historical Backtest:",
      queueStatusLabels: {
        open: "OPEN",
        escalated: "ESCALATED",
        resolved: "RESOLVED",
      },
      graphTitle: "Fraud Entity Graph (@xyflow/react)",
      graphSubtitle:
        "Links PII-masked cases and IOCs. High-precision Hubs (Bank Account / Phone / Domain) bridging >= 2 risky reports form Fraud Campaigns.",
      graphHubBadge: "HUB",
      graphCampaignsHeading: "Auto-Detected Fraud Campaigns (BFS Clustering)",
      graphCampaignCasesLabel: "cases",
      graphCampaignAvgScoreLabel: "Avg Risk",
      graphCampaignPivotLabel: "Pivot IOC",
      graphCampaignBacktestBtn: "Backtest Pivot IOC",
      graphEmpty: "No graph nodes yet. Submit or seed cases to inspect cross-case IOC hubs.",
      graphInspectorHeading: "Selected Node Inspector",
      graphInspectorEmpty: "Click any Case or IOC node in the graph to inspect linked entities.",
      graphInspectorCaseTitle: "Scan Case Details (PII-Masked)",
      graphInspectorIocTitle: "IOC Entity Details",
      graphInspectorLinkedCases: "Linked cases",
      graphInspectorProposeBtn: "Propose & Backtest Case",
      graphInspectorBacktestIocBtn: "Load IOC into Custom Backtest",
      backtestHeading: "Rule Proposal + Historical Transaction Backtest",
      backtestSubtitle:
        "Simulate candidate rules against anonymized historical transactions before pushing live blocks.",
      backtestRunCustomBtn: "Run Custom Backtest",
      backtestRunning: "Running Historical Backtest...",
      backtestNoCandidates:
        "Select a case from the queue or submit a Custom Rule below to simulate historical precision and FPR.",
      backtestRecommendedBadge: "Recommended 0% FPR",
      backtestZeroDayBadge: "Targeted Zero-Day · 0% FPR",
      backtestCleanCaseWarningTitle:
        "Caution: Source case is rated ALLOW (low risk)",
      backtestCleanCaseWarningBody:
        "Auto-recommendation is disabled for low-risk ALLOW cases. Verify manually before approving any blocking rule.",
      backtestCustomHeading: "Custom Rule Backtest Simulator (narrow IOC vs broad BIN)",
      backtestPatternTypeLabel: "Pattern Type",
      backtestPatternValueLabel: "Pattern Value",
      backtestPatternValuePlaceholder: "e.g. 970422 or huy the hoi vien",
      backtestActionLabel: "Action",
      backtestRuleNameLabel: "Rule Display Name",
      backtestRuleNamePlaceholder: "Concise rule description...",
      backtestMetricNewScams: "Newly Caught Scams",
      backtestMetricCaught: "Total Scams Caught",
      backtestMetricFalsePositives: "Clean False Positives",
      backtestMetricFpr: "False Positive Rate",
      backtestMetricPrecision: "Precision",
      backtestMetricRecall: "Recall",
      backtestCleanRefsLabel: "Impacted clean tx refs",
      backtestHighFprWarning:
        "FALSE POSITIVE WARNING: This rule hits clean historical transactions. Explicit confirmation is required before approving.",
      backtestConfirmHighFprLabel:
        "I reviewed the impacted clean transactions and explicitly confirm approving a rule that causes false positives.",
      backtestApproveButton: "Approve & Push Live to Surface 1",
      backtestApprovingButton: "Validating & saving...",
      backtestAdvisoryAi: "Gemini Flash-Lite Commentary",
      backtestAdvisoryDet: "Deterministic Evaluation",
      rulesTableHeading: "Fraud Rules Lifecycle (Postgres Live)",
      rulesSearchPlaceholder: "Search rule name, pattern, or type...",
      rulesFilterAll: "All",
      rulesColStatus: "Status",
      rulesColTypeAction: "Type & Action",
      rulesColNamePattern: "Rule Name & IOC Pattern",
      rulesColBacktest: "Backtest (+Scam / FPR)",
      rulesColActions: "Actions",
      rulesTableEmpty: "No rules persisted yet. Click Seed to load 3 starter rules.",
      rulesStatusLabels: {
        active: "ACTIVE",
        draft: "DRAFT",
        archived: "ARCHIVED",
      },
      rulesApproveDraftButton: "Approve Live",
      rulesArchiveButton: "Archive",
      rulesBacktestRowButton: "Backtest",
      campaignBrief: {
        triggerBtn: "Brief AI",
        drawerTitle: "Campaign Intelligence Brief (AI Copilot)",
        reviewWarning:
          "AI soạn, cần chuyên viên duyệt trước khi phát hành · Analyst review required before release",
        tabVi: "VI · Vietnamese",
        tabEn: "EN · English",
        closeBtn: "Close",
        loading: "Aggregating verified DB cases and drafting campaign brief...",
        retryBtn: "Retry",
        tierLabel: "Synthesis Tier",
        tierAiLabel: "Gemini Flash-Lite",
        tierDetLabel: "Deterministic Fallback",
        modelLabel: "Model",
        deterministicModel: "deterministic-v1",
        latencyLabel: "Latency",
        factsHeading: "Server-Verified Campaign Facts",
        factCases: "Verified Cases",
        factAvgRisk: "Avg Risk Score",
        factWindow: "Time Window (UTC)",
        factVerdicts: "Verdict Breakdown",
        factPivotIocs: "Pivot IOCs (PII-Masked)",
        factTopPatterns: "Top Scam Patterns",
        factNone: "None recorded",
        tacticHeading: "Campaign Tactic Summary",
        actionsHeading: "3 Recommended Ops Actions",
        customerAlertHeading: "Customer Safety Alert (0 PII · <= 280 chars)",
        regulatorNoteHeading: "Regulatory / Supervisory Draft Note (VI · <= 600 chars)",
        copyBtn: "Copy",
        copiedBtn: "Copied",
        errorUnauthorized:
          "Analyst session expired (401). Please sign in again.",
        errorForbidden:
          "Request blocked by Origin Guard (403).",
        errorNotFound:
          "No matching valid cases found in database (404).",
        errorRateLimited:
          "Brief rate limit reached (10/min). Please retry shortly.",
        errorGeneric:
          "Unable to generate Campaign Brief right now. Please retry.",
      },
      errors: {
        unauthorized: "Analyst session missing or expired. Please sign in again.",
        invalidPasscode: "Invalid or missing Fraud Ops access code. Please retry.",
        passcodeUnconfigured:
          "Production server is missing OPS_ACCESS_CODE or session secret (fail-closed 503).",
        network: "Unable to reach Fraud Ops API. Please retry.",
        validation: "Invalid rule pattern format (e.g. 64-char hex for HMAC, 6 digits for BIN).",
        highFprGuard:
          "Server blocked Approve because this rule hits clean historical transactions. Confirm the checkbox if intentional.",
        ruleUnsafe:
          "Rule rejected: too broad or overlaps official domains (e.g. a whole suffix like com.vn, a keyword like 'shop', an entire bank BIN, or a non-enforceable heuristic). Pick a more specific entity.",
        shortKeyword: "qr_purpose_keyword and domain_keyword must be at least 4 characters long.",
        rateLimited: "Rate limit exceeded. Please wait a few seconds before retrying.",
      },
    },
    status: {
      sliceTag: "DUAL-SURFACE · LIVE DEMO",
      notImplemented: "Live in Slice 3",
    },
  },
};
