import { ImageResponse } from "next/og";

export const alt = "TinPay - Pre-Payment Scam Shield & Fintech Fraud Ops";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#fff8fb",
        }}
      >
        <div
          style={{
            display: "flex",
            width: "100%",
            height: 12,
            background: "linear-gradient(90deg, #A50064 0%, #D82D8B 55%, #FF6B7A 100%)",
          }}
        />
        <div
          style={{
            display: "flex",
            flexGrow: 1,
            padding: "36px 48px 48px 48px",
          }}
        >
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: "#ffffff",
            border: "2px solid #fbcfe8",
            borderRadius: 28,
            padding: "48px 56px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 36,
            }}
          >
            {/* TinPay dual-card mark, same geometry as /brand/tinpay-mark.png */}
            <svg width="150" height="144" viewBox="0 0 100 96" fill="none">
              <defs>
                <linearGradient id="ogBack" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#A50064" />
                  <stop offset="1" stopColor="#D82D8B" />
                </linearGradient>
                <linearGradient id="ogFront" x1="0" y1="1" x2="1" y2="0">
                  <stop offset="0" stopColor="#D82D8B" />
                  <stop offset="1" stopColor="#FF6B7A" />
                </linearGradient>
              </defs>
              <path
                d="M2.5 26.5 L63.4 2.5 L63.4 53 L2.5 77 Z"
                fill="url(#ogBack)"
                stroke="url(#ogBack)"
                strokeWidth="4"
                strokeLinejoin="round"
              />
              <path
                d="M36.4 42.5 L97.5 19 L97.5 69 L36.4 93 Z"
                fill="url(#ogFront)"
                fillOpacity="0.94"
                stroke="url(#ogFront)"
                strokeOpacity="0.94"
                strokeWidth="4"
                strokeLinejoin="round"
              />
            </svg>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  color: "#A50064",
                  fontSize: 18,
                  fontWeight: 700,
                  letterSpacing: "0.12em",
                }}
              >
                MOMO TECH CONTEST 2026
              </div>
              <div
                style={{
                  display: "flex",
                  color: "#1f2937",
                  fontSize: 64,
                  fontWeight: 800,
                  lineHeight: 1.05,
                }}
              >
                TinPay
              </div>
              <div
                style={{
                  display: "flex",
                  color: "#334155",
                  fontSize: 28,
                  fontWeight: 600,
                }}
              >
                Pre-Payment Scam Shield & Fintech Fraud Ops
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              color: "#475569",
              fontSize: 22,
              fontWeight: 500,
              paddingTop: 12,
              paddingBottom: 12,
              borderTop: "1px solid #fce7f3",
              borderBottom: "1px solid #fce7f3",
            }}
          >
            VietQR EMVCo | Zero-SSRF | Gemini Circuit Breaker | Entity Graph
          </div>

          <div
            style={{
              display: "flex",
              gap: 16,
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#047857",
                background: "#ecfdf5",
                border: "1px solid #a7f3d0",
                borderRadius: 9999,
                padding: "10px 24px",
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              ALLOW
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#b45309",
                background: "#fffbeb",
                border: "1px solid #fde68a",
                borderRadius: 9999,
                padding: "10px 24px",
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              WARN
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#c2410c",
                background: "#fff7ed",
                border: "1px solid #fed7aa",
                borderRadius: 9999,
                padding: "10px 24px",
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              COOLING-OFF 60s
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#be123c",
                background: "#fff1f2",
                border: "1px solid #fecdd3",
                borderRadius: 9999,
                padding: "10px 24px",
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              BLOCK
            </div>
          </div>
        </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
