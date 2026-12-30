import type { BlogPost } from "../types";

export default {
  slug: "google-tag-manager-einbinden",
  title:
    "Google Tag Manager einbinden und die Domain bei Google, Meta, Bing und Pinterest bestätigen",
  seoTitle: "Google Tag Manager einbinden im Online-Shop – wawisys",
  description:
    "Google Tag Manager einbinden ohne Code: Container-ID eintragen, Laden nach Einwilligung. Dazu Bestätigungs-Tags für Search Console, Meta, Bing.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: [
    "google tag manager einbinden",
    "google search console bestätigen",
    "facebook domain verifizieren",
    "bestätigungs-tags shop",
  ],
  answer:
    "Den Google Tag Manager einbinden heißt in wawisys: In der App „Cookie-Banner“ die Container-ID (GTM-…) eintragen und die Kategorie wählen. Der Shop lädt den Container erst nach Einwilligung und schreibt Ansicht, Warenkorb, Kassenbeginn und Kauf in den dataLayer. Bestätigungs-Codes für Google Search Console, Meta, Bing und Pinterest trägst du im SEO-Bereich ein.",
  body: `
    Wer Werbung schaltet oder die Reichweite messen will, braucht zwei Dinge: einen Tag, der misst, und die Bestätigung, dass die Domain wirklich dir gehört. Bisher musstest du dafür oft Code in die Seite kopieren. Ab jetzt reicht es, den Google Tag Manager einbinden zu lassen und die Codes der Plattformen einzutragen – den Rest erledigt der Shop.

    ## Wie kann ich den Google Tag Manager einbinden?

    1. Unter „Apps“ den [Cookie-Banner](/blog/cookie-banner) öffnen.
    2. Bei „Google-Tag-Manager-Container (GTM-…)“ die Container-ID eintragen. Du findest sie in Google Tag Manager oben neben dem Containernamen.
    3. Unter „Tag Manager gehört zu“ die Kategorie wählen. Voreingestellt sind die Werbe-Cookies.
    4. „Speichern“ tippen.

    Der Container lädt erst, wenn der Besucher dieser Kategorie zustimmt. Ohne Einwilligung schickt der Shop keine Anfrage an Google. Der Tag Manager steht automatisch im Präferenz-Center und im Text für deine Datenschutzerklärung.

    ## Welche Daten bekommt der Tag Manager?

    Der Shop schreibt vier Ereignisse im GA4-Format in den dataLayer: Artikel angesehen (view_item), in den Warenkorb (add_to_cart), Kasse begonnen (begin_checkout) und Kauf (purchase) mit Bestellwert, Währung und Bestellnummer. Kundendaten wie Name oder E-Mail sind nicht dabei. Im Container legst du fest, welche Tags darauf reagieren.

    Wichtig: Tags im Container dürfen nur Google-Server ansprechen. Meta, TikTok, Pinterest und Matomo trägst du direkt im Cookie-Banner ein – der Shop lässt sonst keine fremden Server zu. Für Google Ads reicht oft der Google-Tag mit der [Ads-Conversion beim Kauf](/blog/google-ads-conversion-tracking).

    ## Wie bestätige ich die Domain in der Google Search Console?

    1. In der Search Console eine Property mit „URL-Präfix“ anlegen und „HTML-Tag“ wählen.
    2. In wawisys unter „SEO“ ganz unten bei „Bestätigungs-Tags“ den Code eintragen – oder einfach den ganzen Meta-Tag einfügen, den Google anzeigt.
    3. „Speichern“ tippen und in der Search Console auf „Bestätigen“ klicken.

    Genauso geht es für Meta (Business-Einstellungen → Domains → Meta-Tag), Bing Webmaster Tools und Pinterest. Der Shop schreibt die Tags in jede Seite, auch wenn er noch nicht eröffnet ist. Passt ein eingefügter Tag nicht zur Plattform, sagt das Formular Bescheid. Mehr zu Titeln und Beschreibungen steht in [SEO im Online-Shop](/blog/seo-im-online-shop).
  `,
  faq: [
    {
      q: "Brauche ich Google Tag Manager, wenn ich schon den Google-Tag nutze?",
      a: "Nein. Für Google Analytics und Google-Ads-Conversions reicht der Google-Tag im Cookie-Banner. Den Tag Manager brauchst du, wenn du Tags selbst bei Google verwalten willst. Nutze nicht beide für dieselbe Analytics-Property, sonst zählt Google doppelt.",
    },
    {
      q: "Lädt der Shop den Tag Manager auch ohne Einwilligung?",
      a: "Nein. Wenn ich den Google Tag Manager einbinden lasse, lädt er erst nach Zustimmung zur gewählten Kategorie, voreingestellt die Werbe-Cookies.",
    },
    {
      q: "Muss ich für die Bestätigung bei Google Search Console Code kopieren?",
      a: "Nein. Du trägst nur den Code ein oder fügst den Meta-Tag ein, den die Plattform zeigt. Der Shop setzt ihn selbst in jede Seite.",
    },
  ],
  related: ["cookie-banner", "google-ads-conversion-tracking", "seo-im-online-shop"],
} satisfies BlogPost;
