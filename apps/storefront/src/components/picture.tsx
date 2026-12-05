import { preload } from "react-dom";
import { pickWidth, srcSet, type StoredImage } from "@wawisys/media/srcset";

interface Props {
  image: StoredImage & { width?: number; height?: number };
  alt: string;
  /** sizes-Attribut, z. B. „(min-width: 768px) 25vw, 50vw“ */
  sizes: string;
  /** Größtes Bild im ersten Blick (LCP): sofort laden, hohe Priorität */
  priority?: boolean;
  className?: string;
}

/** Produkt- und Bannerbilder: AVIF, sonst WebP, in den gespeicherten Breiten (packages/media). */
export function Picture({ image, alt, sizes, priority = false, className }: Props) {
  // LCP-Bild schon im <head> ankündigen, damit es nicht hinter CSS und JavaScript wartet
  if (priority) {
    preload(`/media/${image.basePath}-${pickWidth(image, 640)}.avif`, {
      as: "image",
      type: "image/avif",
      imageSrcSet: srcSet(image, "avif"),
      imageSizes: sizes,
      fetchPriority: "high",
    });
  }
  return (
    <picture>
      <source type="image/avif" srcSet={srcSet(image, "avif")} sizes={sizes} />
      {}
      <img
        src={`/media/${image.basePath}-${pickWidth(image, 640)}.webp`}
        srcSet={srcSet(image, "webp")}
        sizes={sizes}
        alt={alt}
        width={image.width}
        height={image.height}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        className={className}
      />
    </picture>
  );
}
