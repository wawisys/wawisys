import path from "node:path";
import { z } from "zod";
import {
  and,
  clientIp,
  eq,
  getReviewSettings,
  MAX_REVIEW_PHOTOS,
  parseReviewAnswers,
  questionsForProduct,
  REVIEW_BODY_MAX,
  REVIEW_BODY_MIN,
  REVIEW_TITLE_MAX,
  ReviewRequestError,
  schema,
  submitRequestedReview,
  submitReview,
  takeToken,
  withTenant,
  type ReviewImage,
} from "@wawisys/db";
import { ImageError, MAX_UPLOAD_BYTES, removeImage, storeImage } from "@wawisys/media";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";

/*
 * Bewertung abgeben (Phase R1/R2). Eigene Route statt Server-Aktion, weil Fotos größer sind als
 * deren 1-MB-Grenze. Der Browser verkleinert die Fotos vorher; hier wird alles noch einmal geprüft.
 * Zwei Wege: über die Produktseite (mit E-Mail, Bestätigung per Mail) oder über den Link aus der
 * Bitte um Bewertung (`requestToken`, ohne zweite Bestätigung). Dazu Antworten auf eigene Fragen (R3).
 * `productId=shop` ist eine Shopbewertung (R4): ohne Fotos, Variante und eigene Fragen.
 */

const HOUR = 60 * 60_000;
const ROOT = path.resolve(env.STORAGE_DIR);
const TOO_MANY = "Zu viele Bewertungen in kurzer Zeit. Bitte versuche es später noch einmal.";

/** Artikel oder „shop“ für eine Shopbewertung (R4) */
const target = z.union([z.literal("shop"), z.uuid()]);

const common = {
  productId: target,
  rating: z.coerce.number().int().min(1, "Bitte wähle 1 bis 5 Sterne.").max(5),
  title: z.string().trim().max(REVIEW_TITLE_MAX).default(""),
  body: z
    .string()
    .trim()
    .min(REVIEW_BODY_MIN, `Bitte schreib mindestens ${REVIEW_BODY_MIN} Zeichen.`)
    .max(REVIEW_BODY_MAX, `Höchstens ${REVIEW_BODY_MAX} Zeichen.`),
  name: z.string().trim().min(2, "Bitte gib deinen Namen an.").max(80),
  terms: z.literal("on", "Bitte stimme den Nutzungsbedingungen zu."),
};

const fromProductPage = z.object({
  ...common,
  variantLabel: z.string().trim().max(120).default(""),
  email: z.email("Bitte gib eine gültige E-Mail-Adresse an.").max(200),
});

// Die Adresse kennt die Anfrage
const fromRequest = z.object({ ...common, requestToken: z.string().regex(/^[\w-]{20,64}$/) });

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const front = await getFront((await params).key);
  if (!front) return json({ error: "Shop nicht gefunden." }, 404);
  // Nur aus dem eigenen Shop (kein Absenden von fremden Seiten)
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host)
    return json({ error: "Nicht erlaubt." }, 403);
  const { tenantId, shopId } = front.shop;
  const settings = await withTenant(db, tenantId, (tx) => getReviewSettings(tx));
  if (!settings.enabled) return json({ error: "Bewertungen sind in diesem Shop aus." }, 404);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Die Daten ließen sich nicht lesen." }, 400);
  }
  // Ausgefülltes Fangfeld: so tun, als wäre alles gut
  if (String(form.get("website") ?? "") !== "") return json({ ok: true });
  const values = Object.fromEntries(
    [...form.entries()].filter((e): e is [string, string] => typeof e[1] === "string"),
  );
  const invalid = (error: z.ZodError) => {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return json({ error: "Bitte prüfe die markierten Felder.", fieldErrors }, 422);
  };
  const ip = clientIp(request.headers.get("x-real-ip"));

  /** Eigene Fragen des Artikels prüfen (R3); Fehler zusammen mit denen der übrigen Felder */
  const checkAnswers = async (productId: string, error?: z.ZodError) => {
    // Shopbewertungen haben keine eigenen Fragen und keine Fotos
    const shopReview = productId === "shop";
    if (shopReview && form.getAll("photos").some((f) => f instanceof File && f.size > 0)) {
      const message = "Shopbewertungen haben keine Fotos.";
      return {
        answers: [],
        response: json({ error: message, fieldErrors: { photos: message } }, 422),
      };
    }
    const questions =
      !shopReview && z.uuid().safeParse(productId).success
        ? await withTenant(db, tenantId, (tx) => questionsForProduct(tx, productId))
        : [];
    const { answers, errors } = parseReviewAnswers(questions, values);
    const fieldErrors: Record<string, string> = { ...errors };
    for (const issue of error?.issues ?? []) fieldErrors[String(issue.path[0])] ??= issue.message;
    return {
      answers,
      response:
        Object.keys(fieldErrors).length > 0
          ? json({ error: "Bitte prüfe die markierten Felder.", fieldErrors }, 422)
          : null,
    };
  };

  if (values.requestToken !== undefined) {
    const parsed = fromRequest.safeParse(values);
    const checked = await checkAnswers(String(values.productId ?? ""), parsed.error);
    if (!parsed.success || checked.response) return checked.response ?? invalid(parsed.error!);
    const data = parsed.data;
    if (ip && takeToken(`review:${shopId}:ip:${ip}`, 30, Date.now(), HOUR) !== true)
      return json({ error: TOO_MANY }, 429);
    return storeAndSave(form, tenantId, data.productId, async (stored) => {
      try {
        const result = await withTenant(db, tenantId, (tx) =>
          submitRequestedReview(
            tx,
            tenantId,
            data.requestToken,
            {
              productId: data.productId === "shop" ? null : data.productId,
              name: data.name,
              rating: data.rating,
              title: data.title,
              body: data.body,
              answers: checked.answers,
            },
            stored,
          ),
        );
        await Promise.all(result.removed.map((image) => removeImage(ROOT, image).catch(() => {})));
        return json({
          ok: true,
          published: result.outcome === "published",
          thanksCode: result.thanksCode,
        });
      } catch (error) {
        if (error instanceof ReviewRequestError) return json({ error: error.message }, 409);
        throw error;
      }
    });
  }

  const parsed = fromProductPage.safeParse(values);
  const checked = await checkAnswers(String(values.productId ?? ""), parsed.error);
  if (!parsed.success || checked.response) return checked.response ?? invalid(parsed.error!);
  const data = parsed.data;
  const byIp = ip ? takeToken(`review:${shopId}:ip:${ip}`, 10, Date.now(), HOUR) : true;
  const byMail = takeToken(
    `review:${shopId}:mail:${data.email.toLowerCase()}`,
    3,
    Date.now(),
    HOUR,
  );
  if (byIp !== true || byMail !== true) return json({ error: TOO_MANY }, 429);
  if (data.productId === "shop") {
    await withTenant(db, tenantId, (tx) =>
      submitReview(tx, tenantId, {
        productId: null,
        variantLabel: "",
        email: data.email,
        name: data.name,
        rating: data.rating,
        title: data.title,
        body: data.body,
      }),
    );
    return json({ ok: true });
  }
  const productId = data.productId;
  const product = await withTenant(db, tenantId, async (tx) => {
    const [row] = await tx
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(and(eq(schema.products.id, productId), eq(schema.products.active, true)));
    return row ?? null;
  });
  if (!product) return json({ error: "Diesen Artikel gibt es nicht mehr." }, 404);
  return storeAndSave(form, tenantId, product.id, async (stored) => {
    await withTenant(db, tenantId, (tx) =>
      submitReview(
        tx,
        tenantId,
        {
          productId: product.id,
          variantLabel: data.variantLabel,
          email: data.email,
          name: data.name,
          rating: data.rating,
          title: data.title,
          body: data.body,
          answers: checked.answers,
        },
        stored,
      ),
    );
    return json({ ok: true });
  });
}

/** Fotos speichern, dann `save` – schlägt etwas fehl, werden die Dateien wieder gelöscht */
async function storeAndSave(
  form: FormData,
  tenantId: string,
  productId: string,
  save: (stored: ReviewImage[]) => Promise<Response>,
): Promise<Response> {
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_REVIEW_PHOTOS) {
    const message = `Höchstens ${MAX_REVIEW_PHOTOS} Fotos.`;
    return json({ error: message, fieldErrors: { photos: message } }, 422);
  }
  const stored: ReviewImage[] = [];
  try {
    for (const file of files) {
      if (file.size > MAX_UPLOAD_BYTES) throw new ImageError("Ein Foto ist größer als 10 MB.");
      const image = await storeImage(
        ROOT,
        `reviews/${tenantId}/${productId}`,
        Buffer.from(await file.arrayBuffer()),
      );
      stored.push({
        basePath: image.basePath,
        widths: image.widths,
        width: image.width,
        height: image.height,
      });
    }
    const response = await save(stored);
    if (!response.ok)
      await Promise.all(stored.map((image) => removeImage(ROOT, image).catch(() => {})));
    return response;
  } catch (error) {
    await Promise.all(stored.map((image) => removeImage(ROOT, image).catch(() => {})));
    if (error instanceof ImageError)
      return json({ error: error.message, fieldErrors: { photos: error.message } }, 422);
    throw error;
  }
}
