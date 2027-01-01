import { API_SCOPES, APP_EVENTS, WEBHOOK_EVENTS } from "@wawisys/db";
import { env } from "@/lib/env";

/*
 * OpenAPI 3.1 der öffentlichen REST-API. Von Hand gepflegt, nah am Code: Pfade und Schemas
 * ändern, wenn sich die Routen unter src/app/api/v1 oder lib/api/serialize.ts ändern.
 */

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: unknown, description = "OK") => ({
  description,
  content: { "application/json": { schema } },
});
const errors = {
  401: { $ref: "#/components/responses/Unauthorized" },
  403: { $ref: "#/components/responses/Forbidden" },
  429: { $ref: "#/components/responses/RateLimited" },
};
const paging = [
  {
    name: "limit",
    in: "query",
    schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
  },
  { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
];
const idParam = {
  name: "id",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};
const imageIdParam = { ...idParam, name: "image_id" };
const list = (item: string) => ({
  type: "object",
  properties: {
    data: { type: "array", items: ref(item) },
    limit: { type: "integer" },
    offset: { type: "integer" },
  },
});
const one = (item: string) => ({ type: "object", properties: { data: ref(item) } });

const address = {
  type: "object",
  required: ["name", "street", "postal_code", "city", "country"],
  properties: {
    name: { type: "string" },
    company: { type: ["string", "null"] },
    street: { type: "string" },
    street2: { type: ["string", "null"] },
    postal_code: { type: "string" },
    city: { type: "string" },
    country: { type: "string", description: "ISO-3166-Code, z. B. DE" },
  },
};

export function GET() {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "wawisys API",
      version: "1",
      description:
        "REST-API für Artikel, Bestand, Kunden, Kundenabos und Bewertungen. Anmeldung mit einem API-Schlüssel aus Einstellungen → API-Schlüssel " +
        "(Authorization: Bearer wws_…) oder mit dem Zugang einer eigenen App (wwa_…, Anleitung docs/EIGENE-APPS.md). Preise in Cent (brutto), Zeitstempel ISO 8601. Limit: 120 Anfragen pro " +
        "Minute und Schlüssel. Webhooks: signiert mit HMAC-SHA256, Header X-Wawisys-Signature: t=<sekunden>,v1=<hex> " +
        "über „<t>.<body>“; Ereignisse: " +
        Object.keys(WEBHOOK_EVENTS).join(", ") +
        ". Eigene Apps bekommen zusätzlich: " +
        Object.keys(APP_EVENTS).join(", ") +
        ".",
    },
    servers: [{ url: `${env.APP_URL}/api/v1` }],
    security: [{ apiKey: [] }],
    paths: {
      "/products": {
        get: {
          summary: "Artikel auflisten",
          "x-scope": "products:read",
          parameters: [
            {
              name: "q",
              in: "query",
              schema: { type: "string" },
              description: "Suche in Titel, SKU, EAN",
            },
            { name: "status", in: "query", schema: { enum: ["active", "inactive"] } },
            ...paging,
          ],
          responses: { 200: json(list("Product")), ...errors },
        },
        post: {
          summary: "Artikel anlegen oder aktualisieren (Abgleich per SKU)",
          description:
            "Gibt es eine der SKUs schon, wird dieser Artikel aktualisiert: Optionen und Varianten werden " +
            "zusammengeführt, nichts wird gelöscht, fehlende Felder bleiben unverändert. `stock` ist der Zielbestand " +
            "und wird als Korrektur ins Lagerjournal gebucht.",
          "x-scope": "products:write",
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("ProductUpsert") } },
          },
          responses: {
            200: json(one("Product"), "Aktualisiert"),
            201: json(one("Product"), "Angelegt"),
            409: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/products/{id}": {
        get: {
          summary: "Artikel lesen",
          "x-scope": "products:read",
          parameters: [idParam],
          responses: {
            200: json(one("Product")),
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
        delete: {
          summary: "Artikel löschen",
          "x-scope": "products:write",
          parameters: [idParam],
          responses: {
            204: { description: "Gelöscht" },
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/products/{id}/images": {
        post: {
          summary: "Bild zu einem Artikel hochladen",
          description:
            "multipart/form-data: file (JPG, PNG, WebP, AVIF, bis 10 MB), alt, variant_sku. Wird in AVIF/WebP umgewandelt, Metadaten werden entfernt.",
          "x-scope": "products:write",
          parameters: [idParam],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["file"],
                  properties: {
                    file: { type: "string", format: "binary" },
                    alt: { type: "string" },
                    variant_sku: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            201: json(one("Product"), "Hochgeladen"),
            404: { $ref: "#/components/responses/Error" },
            409: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/products/{id}/images/{image_id}": {
        put: {
          summary: "Bild ersetzen",
          description:
            "multipart/form-data: file (JPG, PNG, WebP, AVIF, bis 10 MB), alt. Platz, Variante und ohne Angabe der Alt-Text bleiben.",
          "x-scope": "products:write",
          parameters: [idParam, imageIdParam],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["file"],
                  properties: {
                    file: { type: "string", format: "binary" },
                    alt: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            200: json(one("Product"), "Ersetzt"),
            404: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
        delete: {
          summary: "Bild löschen",
          "x-scope": "products:write",
          parameters: [idParam, imageIdParam],
          responses: {
            204: { description: "Gelöscht" },
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/stock": {
        get: {
          summary: "Bestand je Variante",
          "x-scope": "stock:read",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" } },
            {
              name: "low",
              in: "query",
              schema: { enum: ["1"] },
              description: "Nur Mindestbestand erreicht",
            },
            ...paging,
          ],
          responses: { 200: json(list("StockLevel")), ...errors },
        },
      },
      "/stock/movements": {
        post: {
          summary: "Bestand buchen",
          "x-scope": "stock:write",
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("StockMovement") } },
          },
          responses: {
            201: json(
              {
                type: "object",
                properties: {
                  data: {
                    type: "object",
                    properties: {
                      variant_id: { type: "string" },
                      sku: { type: "string" },
                      on_hand: {
                        type: "integer",
                        description: "Verkaufbarer Bestand (Summe der Shop-Lager)",
                      },
                    },
                  },
                },
              },
              "Gebucht",
            ),
            404: { $ref: "#/components/responses/Error" },
            409: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/customers": {
        get: {
          summary: "Kunden auflisten",
          "x-scope": "customers:read",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" } },
            {
              name: "member",
              in: "query",
              description: "true = nur Mitglieder",
              schema: { type: "boolean" },
            },
            ...paging,
          ],
          responses: { 200: json(list("Customer")), ...errors },
        },
        post: {
          summary: "Kunden anlegen",
          "x-scope": "customers:write",
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("CustomerInput") } },
          },
          responses: {
            201: json(one("Customer"), "Angelegt"),
            409: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/customer-groups": {
        get: {
          summary: "Kundengruppen auflisten (B2B-Preise)",
          "x-scope": "customers:read",

          responses: { 200: json(list("CustomerGroup")), ...errors },
        },
        post: {
          summary: "Kundengruppe anlegen",
          "x-scope": "customers:write",
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("CustomerGroupInput") } },
          },
          responses: {
            201: json(one("CustomerGroup"), "Angelegt"),
            409: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/customer-groups/{id}": {
        get: {
          summary: "Kundengruppe lesen",
          "x-scope": "customers:read",
          parameters: [idParam],
          responses: {
            200: json(one("CustomerGroup")),
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
        patch: {
          summary: "Kundengruppe ändern (nur übergebene Felder)",
          "x-scope": "customers:write",
          parameters: [idParam],
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("CustomerGroupInput") } },
          },
          responses: {
            200: json(one("CustomerGroup")),
            404: { $ref: "#/components/responses/Error" },
            409: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/customer-groups/{id}/prices": {
        get: {
          summary: "Preise und Staffeln der Gruppe auflisten",
          "x-scope": "customers:read",
          parameters: [idParam, ...paging],
          responses: {
            200: json(list("GroupPrice")),
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
        patch: {
          summary: "Preise und Staffeln per SKU setzen (ganz oder gar nicht)",
          "x-scope": "customers:write",
          parameters: [idParam],
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("GroupPricesInput") } },
          },
          responses: {
            200: { description: "Gespeichert; data.updated = Zahl der Varianten" },
            404: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/customers/{id}": {
        get: {
          summary: "Kunden lesen",
          "x-scope": "customers:read",
          parameters: [idParam],
          responses: {
            200: json(one("Customer")),
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
        patch: {
          summary: "Kunden ändern (nur übergebene Felder)",
          "x-scope": "customers:write",
          parameters: [idParam],
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("CustomerInput") } },
          },
          responses: {
            200: json(one("Customer")),
            404: { $ref: "#/components/responses/Error" },
            409: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/subscriptions": {
        get: {
          summary: "Kundenabos auflisten (neueste zuerst)",
          "x-scope": "subscriptions:read",
          parameters: [
            {
              name: "status",
              in: "query",
              schema: { enum: ["active", "paused", "cancelled", "ended", "failed"] },
            },
            { name: "customer_id", in: "query", schema: { type: "string", format: "uuid" } },
            ...paging,
          ],
          responses: { 200: json(list("Subscription")), ...errors },
        },
      },
      "/subscriptions/{id}": {
        get: {
          summary: "Kundenabo lesen",
          "x-scope": "subscriptions:read",
          parameters: [idParam],
          responses: {
            200: json(one("Subscription")),
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      ...Object.fromEntries(
        (
          [
            [
              "pause",
              "Pausieren – ohne until auf Widerruf, sonst bis zum Datum (höchstens so lange, wie unter Einstellungen → Abos erlaubt)",
              { until: { type: "string", description: "JJJJ-MM-TT oder ISO 8601" } },
            ],
            [
              "resume",
              "Fortsetzen – ohne next_delivery_at zum bisherigen Termin bzw. ab morgen",
              { next_delivery_at: { type: "string", description: "JJJJ-MM-TT oder ISO 8601" } },
            ],
            ["skip", "Nächste Lieferung überspringen", {}],
            [
              "cancel",
              "Kündigen – mode next: zur nächsten möglichen Lieferung (Mindestlaufzeit beachtet), now: sofort",
              {
                mode: { enum: ["next", "now"], default: "next" },
                reason: { type: "string", maxLength: 2000 },
              },
            ],
          ] as const
        ).map(([action, summary, properties]) => [
          `/subscriptions/{id}/${action}`,
          {
            post: {
              summary,
              description:
                "Wirkt wie im Admin, im Namen der Person, die den Schlüssel angelegt hat. Kunden bekommen dieselben Mails.",
              "x-scope": "subscriptions:write",
              parameters: [idParam],
              requestBody: {
                required: false,
                content: { "application/json": { schema: { type: "object", properties } } },
              },
              responses: {
                200: json(one("Subscription")),
                404: { $ref: "#/components/responses/Error" },
                409: { $ref: "#/components/responses/Error" },
                422: { $ref: "#/components/responses/Error" },
                ...errors,
              },
            },
          },
        ]),
      ),
      "/categories": {
        get: {
          summary: "Kategorien auflisten (Shop-Reihenfolge)",
          description:
            "Mit Einleitung (intro, oben auf der Kategorieseite) und Text (description, unter den Artikeln). Beide stehen nur auf Seite 1 der Kategorie.",
          "x-scope": "products:read",
          responses: {
            200: json({
              type: "object",
              properties: { data: { type: "array", items: ref("Category") } },
            }),
            ...errors,
          },
        },
      },
      "/categories/{id}": {
        get: {
          summary: "Kategorie lesen",
          "x-scope": "products:read",
          parameters: [idParam],
          responses: {
            200: json(one("Category")),
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
        patch: {
          summary: "Name, Einleitung oder Text setzen – nur angegebene Felder ändern sich",
          description:
            "description im Textformat der Shopseiten: Absätze mit Leerzeile, # Zwischenüberschrift (H2), - Punkt, **fett**, [Link](/pfad). Leerer Text = keiner. Wirkt sofort im Shop.",
          "x-scope": "products:write",
          parameters: [idParam],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    name: { type: "string", minLength: 2, maxLength: 80 },
                    intro: { type: "string", maxLength: 300 },
                    description: { type: "string", maxLength: 20000 },
                  },
                },
              },
            },
          },
          responses: {
            200: json(one("Category")),
            404: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/reviews": {
        get: {
          summary: "Bewertungen auflisten (bestätigte, neueste zuerst)",
          description:
            "Artikel- und Shopbewertungen (type shop: Service und Versand, product ist null). Unbestätigte Bewertungen (E-Mail noch nicht bestätigt) gibt es nicht. Webhooks: review.created, review.published; zu Kundenfragen question.created, question.answered.",
          "x-scope": "reviews:read",
          parameters: [
            { name: "status", in: "query", schema: { enum: ["pending", "published", "hidden"] } },
            { name: "product_id", in: "query", schema: { type: "string", format: "uuid" } },
            {
              name: "type",
              in: "query",
              description: "product = Artikelbewertungen, shop = Shopbewertungen",
              schema: { enum: ["product", "shop"] },
            },
            { name: "rating", in: "query", schema: { type: "integer", minimum: 1, maximum: 5 } },
            {
              name: "since",
              in: "query",
              description: "Nur Bewertungen, die seit diesem Zeitpunkt eingegangen sind",
              schema: { type: "string", format: "date-time" },
            },
            { name: "unanswered", in: "query", schema: { enum: ["true", "false"] } },
            ...paging,
          ],
          responses: {
            200: json(list("Review")),
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/reviews/{id}": {
        get: {
          summary: "Bewertung lesen",
          "x-scope": "reviews:read",
          parameters: [idParam],
          responses: {
            200: json(one("Review")),
            404: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
      "/reviews/{id}/reply": {
        post: {
          summary: "Öffentlich antworten – leerer Text entfernt die Antwort",
          description:
            "Die Antwort steht im Shop unter der Bewertung. Mit notify (Standard) bekommt die Person eine Mail, außer bei anonymisierten Bewertungen.",
          "x-scope": "reviews:write",
          parameters: [idParam],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["reply"],
                  properties: {
                    reply: { type: "string", maxLength: 2000 },
                    notify: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: {
            200: json(one("Review")),
            404: { $ref: "#/components/responses/Error" },
            422: { $ref: "#/components/responses/Error" },
            ...errors,
          },
        },
      },
    },
    components: {
      securitySchemes: {
        apiKey: {
          type: "http",
          scheme: "bearer",
          description:
            "Berechtigungen: " +
            Object.entries(API_SCOPES)
              .map(([k, v]) => `${k} (${v})`)
              .join(", "),
        },
      },
      responses: {
        Error: json(ref("Error"), "Fehler"),
        Unauthorized: json(ref("Error"), "Schlüssel fehlt oder ungültig"),
        Forbidden: json(ref("Error"), "Berechtigung fehlt"),
        RateLimited: json(ref("Error"), "Zu viele Anfragen (Header Retry-After)"),
      },
      schemas: {
        Error: {
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: { code: { type: "string" }, message: { type: "string" }, details: {} },
            },
          },
        },
        Variant: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            sku: { type: "string" },
            ean: { type: ["string", "null"] },
            price_gross: { type: "integer", description: "Cent, brutto" },
            currency: { const: "EUR" },
            tax_rate: { enum: [19, 7, 0] },
            option_values: { type: "object", additionalProperties: { type: "string" } },
            stock: { type: "integer" },
            min_stock: { type: ["integer", "null"] },
            weight: { type: ["integer", "null"], description: "Versandgewicht in Gramm" },
            tiers: { type: "array", items: ref("FixedTier") },
          },
        },
        Product: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            title: { type: "string" },
            slug: { type: "string" },
            description: { type: "string" },
            brand: { type: "string" },
            part_numbers: { type: "array", items: { type: "string" } },
            fits_models: { type: "array", items: { type: "string" } },
            search_keywords: { type: "string" },
            seo_title: { type: "string" },
            seo_description: { type: "string" },
            seo_keyword: { type: "string" },
            faq: { type: "array", items: ref("Faq") },
            category: { type: ["string", "null"] },
            active: { type: "boolean" },
            options: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  values: { type: "array", items: { type: "string" } },
                },
              },
            },
            tiers: { type: "array", items: ref("PercentTier") },
            variants: { type: "array", items: ref("Variant") },
            images: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  url: { type: "string" },
                  alt: { type: "string" },
                  variant_id: { type: ["string", "null"] },
                  width: { type: "integer" },
                  height: { type: "integer" },
                },
              },
            },
            created_at: { type: "string", format: "date-time" },
            updated_at: { type: "string", format: "date-time" },
          },
        },
        PercentTier: {
          type: "object",
          required: ["min_quantity", "percent"],
          description: "Staffelpreis für alle Kunden und alle Varianten",
          properties: {
            min_quantity: { type: "integer", minimum: 2, maximum: 9999 },
            percent: { type: "integer", minimum: 1, maximum: 90 },
          },
        },
        FixedTier: {
          type: "object",
          required: ["min_quantity", "price_gross"],
          description: "Fester Staffelpreis einer Variante für alle Kunden",
          properties: {
            min_quantity: {
              type: "integer",
              minimum: 2,
              maximum: 9999,
              description: "Alle Varianten des Artikels zählen zusammen",
            },
            price_gross: { type: "integer", minimum: 1, description: "Cent je Stück, brutto" },
          },
        },
        Faq: {
          type: "object",
          required: ["q", "a"],
          properties: {
            q: { type: "string", maxLength: 200, description: "Frage" },
            a: { type: "string", maxLength: 1200, description: "Antwort, reiner Text" },
          },
        },
        ProductUpsert: {
          type: "object",
          required: ["variants"],
          properties: {
            title: { type: "string", description: "Pflicht für neue Artikel" },
            slug: {
              type: "string",
              maxLength: 80,
              description:
                "Adresse im Shop hinter /produkt/ (a–z, 0–9, Bindestriche); ändert sie sich, leitet die alte weiter",
            },
            description: { type: "string" },
            brand: { type: "string", maxLength: 80, description: "Marke des Herstellers" },
            part_numbers: {
              type: "array",
              maxItems: 40,
              items: { type: "string", maxLength: 60 },
              description: "Herstellernummern (OE- und Vergleichsnummern); [] = entfernen",
            },
            fits_models: {
              type: "array",
              maxItems: 40,
              items: { type: "string", maxLength: 60 },
              description: "Modelle und Typnummern der passenden Geräte; [] = entfernen",
            },
            search_keywords: {
              type: "string",
              maxLength: 300,
              description: "Weitere Suchwörter für die Shopsuche, nicht sichtbar",
            },
            seo_title: {
              type: "string",
              maxLength: 120,
              description: "SEO-Titel; leer = Artikeltitel mit Shopname",
            },
            seo_description: {
              type: "string",
              maxLength: 320,
              description: "Meta-Beschreibung; leer = Anfang der Beschreibung",
            },
            seo_keyword: {
              type: "string",
              maxLength: 80,
              description: "Hauptkeyword für die SEO-Prüfung",
            },
            faq: {
              type: "array",
              maxItems: 10,
              items: ref("Faq"),
              description:
                "Häufige Fragen, sichtbar unter dem Artikel; ersetzt die ganze Liste, [] = entfernen",
            },
            category: { type: ["string", "null"], description: "Name; fehlende werden angelegt" },
            active: { type: "boolean" },
            tiers: {
              type: "array",
              maxItems: 10,
              items: ref("PercentTier"),
              description: "Staffelpreise in Prozent; ersetzt die Liste, [] = entfernen",
            },
            variants: {
              type: "array",
              minItems: 1,
              maxItems: 100,
              items: {
                type: "object",
                required: ["sku"],
                properties: {
                  sku: { type: "string" },
                  ean: { type: ["string", "null"] },
                  price_gross: { type: "integer", description: "Cent; Pflicht für neue Varianten" },
                  tax_rate: { enum: [19, 7, 0] },
                  option_values: {
                    type: "object",
                    additionalProperties: { type: "string" },
                    description: 'z. B. {"Größe": "M"}',
                  },
                  stock: { type: "integer", minimum: 0, description: "Zielbestand" },
                  min_stock: { type: ["integer", "null"], minimum: 0 },
                  weight: { type: "integer", minimum: 0, description: "Versandgewicht in Gramm" },
                  tiers: {
                    type: "array",
                    maxItems: 10,
                    items: ref("FixedTier"),
                    description:
                      "Feste Staffelpreise unter price_gross; ersetzt die Liste, [] = entfernen",
                  },
                },
              },
            },
          },
        },
        StockLevel: {
          type: "object",
          properties: {
            variant_id: { type: "string" },
            product_id: { type: "string" },
            sku: { type: "string" },
            title: { type: "string" },
            option_values: { type: "object" },
            on_hand: { type: "integer" },
            min_stock: { type: ["integer", "null"] },
            weight: { type: ["integer", "null"], description: "Versandgewicht in Gramm" },
            low: { type: "boolean" },
          },
        },
        StockMovement: {
          type: "object",
          required: ["quantity", "reason"],
          properties: {
            sku: { type: "string" },
            variant_id: { type: "string", format: "uuid" },
            quantity: {
              type: "integer",
              description: "receipt > 0, shrinkage < 0, correction ≠ 0",
            },
            reason: { enum: ["receipt", "correction", "shrinkage"] },
            note: { type: "string" },
            warehouse: {
              type: "string",
              description: "Lager per ID oder Name; ohne Angabe das Standard-Lager",
            },
          },
        },
        Subscription: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            number: { type: "integer" },
            status: { enum: ["active", "paused", "cancelled", "ended", "failed"] },
            customer_id: { type: ["string", "null"], format: "uuid" },
            email: { type: "string" },
            plan: {
              type: "object",
              properties: {
                name: { type: "string" },
                interval_unit: { enum: ["day", "week", "month", "year"] },
                interval_count: { type: "integer" },
              },
            },
            payment_mode: { enum: ["charge", "invoice"] },
            started_at: { type: "string", format: "date-time" },
            next_delivery_at: { type: ["string", "null"], format: "date-time" },
            deliveries: { type: "integer", description: "Bisher bezahlte Lieferungen" },
            paused_until: { type: ["string", "null"], format: "date-time" },
            cancelled_at: { type: ["string", "null"], format: "date-time" },
            ends_after_delivery: { type: ["integer", "null"] },
            cancel_reason: { type: ["string", "null"] },
            lines: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  variant_id: { type: ["string", "null"], format: "uuid" },
                  sku: { type: "string" },
                  title: { type: "string" },
                  label: { type: ["string", "null"] },
                  quantity: { type: "integer" },
                  base_price: {
                    type: ["integer", "null"],
                    description: "Grundpreis in Cent; null = aktueller Artikelpreis",
                  },
                },
              },
            },
          },
        },
        CustomerGroup: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string" },
            percent: {
              type: "integer",
              description: "Rabatt auf alle Einmalkäufe ohne festen Preis",
            },
            show_net: { type: "boolean", description: "Kunden sehen Nettopreise" },
            created_at: { type: "string", format: "date-time" },
            updated_at: { type: "string", format: "date-time" },
          },
        },
        CustomerGroupInput: {
          type: "object",
          properties: {
            name: { type: "string", maxLength: 60, description: "Beim Anlegen Pflicht" },
            percent: { type: "integer", minimum: 0, maximum: 90 },
            show_net: { type: "boolean" },
          },
        },
        GroupPrice: {
          type: "object",
          properties: {
            variant_id: { type: "string", format: "uuid" },
            sku: { type: "string" },
            title: { type: "string" },
            list_price_gross: { type: "integer", description: "Normaler Preis in Cent, brutto" },
            price_gross: {
              type: ["integer", "null"],
              description: "Fester Preis der Gruppe in Cent, brutto",
            },
            tiers: {
              type: "array",
              maxItems: 10,
              items: { oneOf: [ref("FixedTier"), ref("PercentTier")] },
              description: "Nur für diese Gruppe; Prozente gelten für alle Varianten des Artikels",
            },
          },
        },
        GroupPricesInput: {
          type: "object",
          required: ["prices"],
          properties: {
            prices: {
              type: "array",
              minItems: 1,
              maxItems: 1000,
              description: "Nicht genannte Artikel und Felder bleiben unverändert",
              items: {
                type: "object",
                required: ["sku"],
                properties: {
                  sku: { type: "string" },
                  price_gross: {
                    type: ["integer", "null"],
                    minimum: 1,
                    description: "Cent brutto, auch bei Gruppen mit Nettopreisen; null = entfernen",
                  },
                  tiers: {
                    type: "array",
                    maxItems: 10,
                    items: { oneOf: [ref("FixedTier"), ref("PercentTier")] },
                    description:
                      "Ersetzt die Staffel der Gruppe, [] = entfernen. Prozente gelten für alle Varianten des Artikels",
                  },
                },
              },
            },
          },
        },
        Customer: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            number: { type: "integer" },
            email: { type: ["string", "null"] },
            first_name: { type: "string" },
            last_name: { type: "string" },
            company: { type: ["string", "null"] },
            phone: { type: ["string", "null"] },
            billing_address: { oneOf: [address, { type: "null" }] },
            shipping_address: { oneOf: [address, { type: "null" }] },
            note: { type: "string" },
            group_id: {
              type: ["string", "null"],
              format: "uuid",
              description: "Kundengruppe (B2B-Preise)",
            },
            member: {
              type: "boolean",
              description: "Hat gerade eine Mitgliedschaft (Abo mit Mitglieds-Plan)",
            },
            created_at: { type: "string", format: "date-time" },
            updated_at: { type: "string", format: "date-time" },
          },
        },
        Category: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string" },
            slug: { type: "string" },
            path: { type: "string", description: "Adresse im Shop, z. B. /kategorie/tee" },
            intro: { type: "string", description: "Kurze Einleitung unter der Überschrift" },
            description: {
              type: "string",
              description: "Text unter den Artikeln (Textformat der Shopseiten)",
            },
            members_only: { type: "boolean" },
            updated_at: { type: "string", format: "date-time" },
          },
        },
        Review: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            type: {
              enum: ["product", "shop"],
              description: "shop = Shopbewertung (Service, Versand) ohne Artikel",
            },
            status: {
              enum: ["pending", "published", "hidden"],
              description: "pending = wartet auf Prüfung, hidden = verborgen (Grund im Admin)",
            },
            rating: { type: "integer", minimum: 1, maximum: 5 },
            title: { type: "string" },
            body: { type: "string" },
            name: { type: "string", description: "Wie angegeben; im Shop steht display_name" },
            display_name: { type: "string", description: "„Vorname N.“" },
            email: { type: ["string", "null"], description: "null nach „Kunde löschen“" },
            product: {
              type: ["object", "null"],
              description: "null bei Shopbewertungen",
              properties: {
                id: { type: "string", format: "uuid" },
                title: { type: "string" },
                slug: { type: "string" },
              },
            },
            variant: { type: ["string", "null"] },
            verified_purchase: { type: "boolean" },
            incentivized: { type: "boolean", description: "Mit Dankeschön-Rabattcode bewertet" },
            source: {
              enum: ["shop", "request", "import"],
              description: "Formular im Shop, Bitte per Mail, Umzug",
            },
            imported_from: { type: ["string", "null"] },
            reply: { type: ["string", "null"] },
            replied_at: { type: ["string", "null"], format: "date-time" },
            helpful_up: { type: "integer" },
            helpful_down: { type: "integer" },
            tags: { type: "array", items: { type: "string" } },
            answers: {
              type: "array",
              items: {
                type: "object",
                properties: { question: { type: "string" }, value: { type: "string" } },
              },
            },
            photos: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  path: { type: "string", description: "Pfad am Shop, z. B. /media/…-800.webp" },
                  width: { type: "integer" },
                  height: { type: "integer" },
                },
              },
            },
            created_at: { type: "string", format: "date-time" },
            published_at: { type: ["string", "null"], format: "date-time" },
          },
        },
        CustomerInput: {
          type: "object",
          properties: {
            email: { type: ["string", "null"], format: "email" },
            first_name: { type: "string" },
            last_name: { type: "string" },
            company: { type: ["string", "null"] },
            phone: { type: ["string", "null"] },
            billing_address: { oneOf: [address, { type: "null" }] },
            shipping_address: { oneOf: [address, { type: "null" }] },
            note: { type: "string" },
            group_id: {
              type: ["string", "null"],
              format: "uuid",
              description: "Kundengruppe (B2B-Preise)",
            },
          },
        },
      },
    },
  };
  return Response.json(spec, {
    headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" },
  });
}
