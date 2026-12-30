import { describe, expect, it } from "vitest";
import { formatBytes, groupFiles, isOwnMediaPath, mediaName } from "./media-library";

const t = (iso: string) => new Date(iso);

describe("groupFiles", () => {
  it("bündelt Breiten und Formate zu einem Bild, ignoriert Fremdes", () => {
    const dir = "tenants/x/theme";
    const images = groupFiles(dir, "theme", [
      { name: "0123456789abcdef-1280.webp", size: 300, mtime: t("2026-12-20T10:00:00Z") },
      { name: "0123456789abcdef-640.webp", size: 100, mtime: t("2026-12-20T09:59:00Z") },
      { name: "0123456789abcdef-640.avif", size: 80, mtime: t("2026-12-20T10:00:00Z") },
      { name: "fedcba9876543210-640.webp", size: 50, mtime: t("2026-12-01T00:00:00Z") },
      { name: "logo.png", size: 999, mtime: t("2026-12-01T00:00:00Z") },
      { name: "../0123456789abcdef-640.webp", size: 1, mtime: t("2026-12-01T00:00:00Z") },
    ]);
    expect(images).toHaveLength(2);
    const first = images.find((i) => i.basePath === `${dir}/0123456789abcdef`)!;
    expect(first.widths).toEqual([640, 1280]);
    expect(first.bytes).toBe(480);
    expect(first.createdAt).toEqual(t("2026-12-20T09:59:00Z"));
  });
});

describe("isOwnMediaPath", () => {
  const id = "11111111-2222-3333-4444-555555555555";
  it("nur Bilder der eigenen Firma in theme und content", () => {
    expect(isOwnMediaPath(id, `tenants/${id}/theme/0123456789abcdef`)).toBe("theme");
    expect(isOwnMediaPath(id, `tenants/${id}/content/0123456789abcdef`)).toBe("content");
    expect(isOwnMediaPath(id, `tenants/other/theme/0123456789abcdef`)).toBeNull();
    expect(isOwnMediaPath(id, `tenants/${id}/products/p/0123456789abcdef`)).toBeNull();
    expect(isOwnMediaPath(id, `tenants/${id}/theme/../content/0123456789abcdef`)).toBeNull();
    expect(isOwnMediaPath(id, `tenants/${id}/theme/0123456789abcdef-640`)).toBeNull();
  });
});

describe("formatBytes", () => {
  it("KB und MB", () => {
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1536 * 1024)).toBe("1,5 MB");
  });
});

describe("mediaName", () => {
  it("nimmt den Dateinamen ohne Endung", () => {
    expect(mediaName("header-marken.jpg")).toBe("header-marken");
    expect(mediaName("  Laden Kiel.webp ")).toBe("Laden Kiel");
    expect(mediaName("ohne-endung")).toBe("ohne-endung");
    expect(mediaName("a\u0007b.png")).toBe("ab");
    expect(mediaName(`${"x".repeat(200)}.png`)).toHaveLength(120);
  });
});
