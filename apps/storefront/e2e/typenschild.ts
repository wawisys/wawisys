import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";

/*
 * Fake-Kamera für die Kamera-Suche (Sprint Q9): ein Typenschild als Videobild (Y4M), das Chrome
 * mit --use-file-for-fake-video-capture abspielt. Gezeichnet im Browser-Canvas, damit der Test
 * keine Bildbibliothek braucht.
 */
export const TYPENSCHILD_Y4M = path.join(tmpdir(), "wawisys-e2e-typenschild.y4m");
export const TYPENSCHILD_PNC = "967 62 34-01";

const W = 1280;
const H = 720;

export async function writeTypenschild(file = TYPENSCHILD_Y4M): Promise<void> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const rgba = await page.evaluate(
      ({ w, h, pnc }) => {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#000000";
        ctx.font = "bold 64px Arial, Helvetica, sans-serif";
        const lines = ["HUSQVARNA", `PNC ${pnc}`, "S/N 20181500123", "230V 50Hz 1600W"];
        lines.forEach((line, i) => ctx.fillText(line, 80, 150 + i * 140));
        return Array.from(ctx.getImageData(0, 0, w, h).data);
      },
      { w: W, h: H, pnc: TYPENSCHILD_PNC },
    );
    // RGBA → YUV 4:2:0 (BT.601)
    const y = Buffer.alloc(W * H);
    const u = Buffer.alloc((W / 2) * (H / 2));
    const v = Buffer.alloc((W / 2) * (H / 2));
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = (j * W + i) * 4;
        const [r, g, b] = [rgba[k]!, rgba[k + 1]!, rgba[k + 2]!];
        y[j * W + i] = Math.round(0.257 * r + 0.504 * g + 0.098 * b + 16);
        if (j % 2 === 0 && i % 2 === 0) {
          const c = (j / 2) * (W / 2) + i / 2;
          u[c] = Math.round(-0.148 * r - 0.291 * g + 0.439 * b + 128);
          v[c] = Math.round(0.439 * r - 0.368 * g - 0.071 * b + 128);
        }
      }
    const frame = Buffer.concat([Buffer.from("FRAME\n"), y, u, v]);
    writeFileSync(
      file,
      Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`), frame, frame]),
    );
  } finally {
    await browser.close();
  }
}
