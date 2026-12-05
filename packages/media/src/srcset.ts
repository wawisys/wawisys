/*
 * srcset für gespeicherte Produktbilder – ohne Abhängigkeiten, läuft überall (Storefront, Admin).
 * Dateien: <basePath>-<breite>.<format>, z. B. tenants/…/products/…/ab12cd-640.webp
 */

export const IMAGE_WIDTHS = [320, 640, 960, 1280, 1920] as const;
export const IMAGE_FORMATS = ["avif", "webp"] as const;
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

export interface StoredImage {
  basePath: string;
  /** Tatsächlich erzeugte Breiten (nie größer als das Original) */
  widths: number[];
}

export function imageUrl(
  image: StoredImage,
  width: number,
  format: ImageFormat,
  prefix = "/media",
): string {
  return `${prefix}/${image.basePath}-${width}.${format}`;
}

/** „/media/…-320.webp 320w, /media/…-640.webp 640w, …“ */
export function srcSet(image: StoredImage, format: ImageFormat, prefix = "/media"): string {
  return image.widths.map((w) => `${imageUrl(image, w, format, prefix)} ${w}w`).join(", ");
}

/** Kleinste erzeugte Breite, die mindestens `wanted` breit ist (sonst die größte). */
export function pickWidth(image: StoredImage, wanted: number): number {
  const sorted = [...image.widths].sort((a, b) => a - b);
  return sorted.find((w) => w >= wanted) ?? sorted.at(-1) ?? 0;
}
