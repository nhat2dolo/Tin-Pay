import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
        }}
      >
        {/* TinPay dual-card mark (MoMo pink #A50064 -> #D82D8B -> #FF6B7A), same geometry as /brand/tinpay-mark.png */}
        <svg width="136" height="131" viewBox="0 0 100 96" fill="none">
          <defs>
            <linearGradient id="tpBack" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#A50064" />
              <stop offset="1" stopColor="#D82D8B" />
            </linearGradient>
            <linearGradient id="tpFront" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#D82D8B" />
              <stop offset="1" stopColor="#FF6B7A" />
            </linearGradient>
          </defs>
          <path
            d="M2.5 26.5 L63.4 2.5 L63.4 53 L2.5 77 Z"
            fill="url(#tpBack)"
            stroke="url(#tpBack)"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M36.4 42.5 L97.5 19 L97.5 69 L36.4 93 Z"
            fill="url(#tpFront)"
            fillOpacity="0.94"
            stroke="url(#tpFront)"
            strokeOpacity="0.94"
            strokeWidth="4"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
