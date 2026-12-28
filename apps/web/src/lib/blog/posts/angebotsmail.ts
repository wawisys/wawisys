import type { BlogPost } from "../types";

export default {
  slug: "angebotsmail-ueber-eigenen-mailserver",
  title: "Angebotsmail über den eigenen Mailserver – das Wochenangebot im Postfach",
  seoTitle: "Angebotsmail über den eigenen Mailserver – wawisys",
  description:
    "Die Angebotsmail bringt das MHD-Wochenangebot zu deinen Newsletter-Abonnenten – über den SMTP deiner Domain, geprüft mit SPF, DKIM und DMARC.",
  date: "2026-12-28",
  kind: "Neu",
  keywords: ["Angebotsmail", "eigener Mailserver", "SMTP der eigenen Domain", "SPF DKIM DMARC"],
  answer:
    "Die Angebotsmail schickt das laufende MHD-Wochenangebot an alle bestätigten Newsletter-Abonnenten deines Shops. Sie geht über den SMTP-Zugang deiner eigenen Domain, nachdem wawisys Anmeldung, Testmail, SPF, DKIM und DMARC geprüft hat. Preis und Text kommen aus dem Angebot von heute; jede Person bekommt höchstens eine Angebotsmail pro Woche.",
  body: `
    Das [MHD-Wochenangebot](/blog/mhd-wochenangebot) steht mit dem [Angebotsbanner](/blog/angebotsbanner-auf-der-startseite) schon auf deiner Startseite. Mit der Angebotsmail erfahren es auch die Kunden, die gerade nicht im Shop sind: Ein Klick im KI Automat, und deine Newsletter-Abonnenten bekommen das Angebot ins Postfach.

    ## Warum geht die Angebotsmail über deinen eigenen Mailserver?

    Werbemails kommen am besten von der Domain, die deine Kunden kennen. Darum trägst du unter „Einstellungen“ → „E-Mail-Versand“ den SMTP-Zugang deines Postfachs ein, etwa bei IONOS, Strato, mittwald oder Google Workspace. Absender ist dann zum Beispiel angebote@deinshop.de, nicht eine fremde Adresse.

    Bevor die erste Angebotsmail rausgeht, prüft wawisys fünf Punkte: Anmeldung am Server, eine Testmail an dich und die DNS-Einträge SPF, DKIM und DMARC deiner Domain. Erst wenn alle fünf bestanden sind, gilt der Server als geprüft. Änderst du später Server, Absender oder Passwort, ist die Prüfung wieder offen. Das Passwort speichert wawisys verschlüsselt und zeigt es nie wieder an.

    Ist der Server geprüft, gehen auch deine normalen Newsletter darüber. Dabei hält sich wawisys an die Zahl „Mails je Stunde“, die du einträgst, damit dein Postfach nicht gesperrt wird. Bestellbestätigungen und Rechnungen laufen weiter über den Standardversand von wawisys.

    ## Was steht in der Angebotsmail?

    Die Mail zeigt das Bild aus dem Banner, den Artikel, den Text des Vorschlags, den Preis der Rabattstufe von heute mit Normalpreis und Grundpreis, das MHD und das Ende des Angebots mit dem Hinweis „solange der Vorrat reicht“. Der Knopf „Zum Angebot“ führt zur Artikelseite, auf der das Angebot schon gewählt ist. Unten stehen Impressum und ein Link zum Abmelden, im Postfach geht das auch mit einem Klick.

    Im Reiter „KI Automat“ → „E-Mail“ siehst du die Vorschau, schickst dir eine Testmail und startest den Versand. Danach zeigt die Seite, wie viele Mails verschickt, offen, gescheitert oder übersprungen sind.

    ## Wer bekommt die Mail – und wann stoppt sie?

    Die Angebotsmail geht nur an Abonnenten, die ihre Anmeldung per [Double-Opt-in](/blog/newsletter-double-opt-in) bestätigt haben. Jede Person bekommt höchstens eine Angebotsmail pro Kalenderwoche. Wer in den letzten 180 Tagen nicht erreichbar war, wird übersprungen.

    Der Versand stoppt von selbst, wenn das Angebot endet oder die Charge leer ist, wenn du „Alles anhalten“ drückst oder wenn mindestens zehn Mails und mehr als ein Fünftel scheitern. Den Grund findest du im Protokoll. Im [automatischen Wochenangebot](/blog/automatisches-wochenangebot) geht sie nach einer Prüfung der Shopseite von selbst raus, von Hand senden geht weiterhin. Unzustellbar-Meldungen, die erst später kommen, landen im Postfach deines Mailservers.
  `,
  faq: [
    {
      q: "Brauche ich für die Angebotsmail einen Dienst wie Brevo oder Mailchimp?",
      a: "Nein. Die Angebotsmail geht über den SMTP deiner eigenen Domain. Anbindungen an Brevo, CleverReach, Mailchimp und Klaviyo stehen im Marktplatz als „Bald“.",
    },
    {
      q: "Was mache ich, wenn SPF, DKIM oder DMARC fehlen?",
      a: "Die Einträge legst du bei deinem Domain-Anbieter an, die Werte nennt dein Mailanbieter. Danach in wawisys erneut „Prüfen“ – ohne alle fünf Punkte geht keine Angebotsmail raus.",
    },
    {
      q: "Können Abonnenten die Angebotsmail abbestellen?",
      a: "Ja. Jede Mail hat einen Abmeldelink und unterstützt das Abmelden mit einem Klick im Postfach. Wer abgemeldet ist, bekommt auch eine bereits gestartete Angebotsmail nicht mehr.",
    },
  ],
  related: [
    "mhd-wochenangebot",
    "automatisches-wochenangebot",
    "angebotsbanner-auf-der-startseite",
    "newsletter-double-opt-in",
  ],
} satisfies BlogPost;
