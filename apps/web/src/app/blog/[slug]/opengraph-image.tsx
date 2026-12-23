import { ImageResponse } from "next/og";
import { POSTS, formatDate, getPost } from "@/lib/blog";
import { OG_COLORS as C } from "@/lib/og-colors";

export const alt = "Beitrag im wawisys-Blog";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return POSTS.map((post) => ({ slug: post.slug }));
}

/** Vorschaubild je Beitrag: Rubrik, Titel, Datum */
export default async function PostImage({ params }: { params: Promise<{ slug: string }> }) {
  const post = getPost((await params).slug);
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
        style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 36, fontWeight: 700 }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: C.brand,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{ width: 18, height: 18, borderRadius: 5, border: `4px solid ${C.surface}` }}
          />
        </div>
        wawisys · Blog
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ fontSize: 30, color: C.brand, fontWeight: 700 }}>{post?.kind ?? "Blog"}</div>
        <div style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1.5 }}>
          {post?.title ?? "wawisys-Blog"}
        </div>
      </div>
      <div style={{ fontSize: 28, color: C.muted }}>
        {`${post ? `${formatDate(post.date)} · ` : ""}Warenwirtschaft und Shop für kleine Händler`}
      </div>
    </div>,
    size,
  );
}
