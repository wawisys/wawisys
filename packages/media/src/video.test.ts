import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { posterResponse, sniffVideo, videoPoster, videoResponse } from "./video.js";

const root = await mkdtemp(path.join(tmpdir(), "wawisys-video-"));
afterAll(() => rm(root, { recursive: true, force: true }));

// Kopf einer MP4-Datei (Box „ftyp“) und eines WebM (EBML)
const MP4 = Buffer.concat([
  Buffer.from([0, 0, 0, 24]),
  Buffer.from("ftypisom"),
  Buffer.alloc(88, 7),
]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(40)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]);

async function put(name: string, body: Buffer) {
  const file = path.join(root, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  return name;
}

const get = (range?: string) =>
  new Request("http://shop.test/media/x", { headers: range ? { range } : {} });

describe("Videodateien (Q10)", () => {
  it("erkennt MP4 und WebM an den ersten Bytes, nicht an der Endung", async () => {
    expect(await sniffVideo(root, await put("a/clip", MP4))).toBe("mp4");
    expect(await sniffVideo(root, await put("a/film", WEBM))).toBe("webm");
    expect(await sniffVideo(root, await put("a/bild", JPEG))).toBeNull();
  });

  it("liefert mit Range aus – ganz, Ausschnitt, Ende, ungültig", async () => {
    const name = await put("t/p/clip.mp4", MP4);
    const whole = (await videoResponse(root, name.split("/"), get()))!;
    expect(whole.status).toBe(200);
    expect(whole.headers.get("content-type")).toBe("video/mp4");
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    expect(Buffer.from(await whole.arrayBuffer())).toEqual(MP4);

    const part = (await videoResponse(root, name.split("/"), get("bytes=4-11")))!;
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 4-11/${MP4.length}`);
    expect(Buffer.from(await part.arrayBuffer()).toString("latin1")).toBe("ftypisom");

    const tail = (await videoResponse(root, name.split("/"), get("bytes=-8")))!;
    expect(tail.headers.get("content-length")).toBe("8");

    const open = (await videoResponse(root, name.split("/"), get("bytes=90-")))!;
    expect(open.headers.get("content-range")).toBe(`bytes 90-${MP4.length - 1}/${MP4.length}`);

    expect((await videoResponse(root, name.split("/"), get("bytes=500-")))!.status).toBe(416);
  });

  it("nur Videos im Speicher, kein Weg hinaus", async () => {
    expect(await videoResponse(root, ["t", "p", "fehlt.mp4"], get())).toBeNull();
    expect(await videoResponse(root, ["a", "clip"], get())).toBeNull();
    expect(await videoResponse(root, ["..", "..", "etc", "x.mp4"], get())).toBeNull();
  });
});

describe("Vorschaubilder von YouTube und Vimeo (Q10)", () => {
  it("holt einmal vom festen Host und liefert danach aus dem Speicher", async () => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(String(url));
      return new Response(new Uint8Array(JPEG));
    }) as unknown as typeof fetch;
    const first = await videoPoster(root, "youtube", "bU2ldhPTTjY", fake);
    expect(first?.mime).toBe("image/jpeg");
    expect(calls).toEqual(["https://i.ytimg.com/vi/bU2ldhPTTjY/hqdefault.jpg"]);
    expect(await videoPoster(root, "youtube", "bU2ldhPTTjY", fake)).not.toBeNull();
    expect(calls).toHaveLength(1);
    const res = await posterResponse(root, ["_video", "youtube", "bU2ldhPTTjY"], fake);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
  });

  it("Vimeo über oEmbed, nur Bilder von i.vimeocdn.com", async () => {
    const answer = (thumb: string) =>
      (async (url: string) =>
        String(url).includes("oembed")
          ? Response.json({ thumbnail_url: thumb })
          : new Response(new Uint8Array(JPEG))) as unknown as typeof fetch;
    expect(
      await videoPoster(root, "vimeo", "76979871", answer("https://i.vimeocdn.com/video/1-d_960")),
    ).not.toBeNull();
    expect(
      await videoPoster(root, "vimeo", "76979872", answer("https://evil.example/x.jpg")),
    ).toBeNull();
  });

  it("ungültige IDs und Nicht-Bilder gibt es nicht", async () => {
    const html = (async () => new Response("<html>")) as unknown as typeof fetch;
    expect(await videoPoster(root, "youtube", "../../etc", html)).toBeNull();
    expect(await videoPoster(root, "dailymotion", "x", html)).toBeNull();
    expect(await videoPoster(root, "youtube", "zNVJNhlYUfU", html)).toBeNull();
    expect((await posterResponse(root, ["_video", "youtube"], html)).status).toBe(404);
  });
});
