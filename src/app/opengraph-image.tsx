import { ImageResponse } from "next/og";

export const alt = "Tin Pay - Pre-Payment Scam Shield & Fintech Fraud Ops";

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
          background: "#f8fafc",
          padding: 48,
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
            border: "2px solid #e2e8f0",
            borderRadius: 28,
            padding: "52px 56px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 36,
            }}
          >
            <div
              style={{
                width: 128,
                height: 128,
                borderRadius: 28,
                background: "linear-gradient(135deg, #be185d 0%, #9d174d 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg
                width="80"
                height="80"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </div>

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
                  color: "#be185d",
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
                  color: "#0f172a",
                  fontSize: 64,
                  fontWeight: 800,
                  lineHeight: 1.05,
                }}
              >
                Tin Pay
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
              borderTop: "1px solid #e2e8f0",
              borderBottom: "1px solid #e2e8f0",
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
    ),
    {
      ...size,
    }
  );
}
