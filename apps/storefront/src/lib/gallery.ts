/** Hochkant 4:5 bis quer 16:9 – darüber hinaus würde die Galerie zu hoch oder zu flach */
const MIN = 4 / 5;
const MAX = 16 / 9;

/** Seitenverhältnis der Galerie: das des Titelbilds, damit es ganz zu sehen ist */
export function galleryRatio(images: { width: number; height: number }[]): number {
  const first = images[0];
  if (!first?.width || !first.height) return MIN;
  return Math.round(Math.min(MAX, Math.max(MIN, first.width / first.height)) * 1000) / 1000;
}
