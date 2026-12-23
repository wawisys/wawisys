import { ImageResponse } from "next/og";
import { OG_COLORS } from "@/lib/og-colors";

export const alt = "wawisys – Dein Lager, dein Shop, deine Bestellungen. In einer App.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = OG_COLORS;

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background: `linear-gradient(140deg, ${C.surface} 55%, ${C.brandSoft})`,
        color: C.text,
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, fontWeight: 700 }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: C.brand,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{ width: 20, height: 20, borderRadius: 6, border: `4px solid ${C.surface}` }}
          />
        </div>
        wawisys
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>
          Dein Lager, dein Shop, deine Bestellungen.
        </div>
        <div style={{ fontSize: 72, fontWeight: 700, color: C.brand, letterSpacing: -2 }}>
          In einer App.
        </div>
      </div>
      <div style={{ fontSize: 28, color: C.muted }}>
        Warenwirtschaft und Shop für kleine Händler · gehostet in Deutschland
      </div>
    </div>,
    size,
  );
}
