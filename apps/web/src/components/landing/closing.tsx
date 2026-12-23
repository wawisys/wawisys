import Link from "next/link";
import { ConsentSettingsLink } from "@wawisys/consent/react";
import { buttonClass } from "@wawisys/ui";
import { FAQ, FOOTER, LINKS } from "@/lib/site";
import { trackingActive, trackingSettings } from "@/lib/tracking";
import { Heading, Logo, Section, Ticks } from "./parts";

/* Unterer Teil der Startseite: Apps, Deutschland, FAQ, Abschluss, Footer (Preise: pricing.tsx) */

const APP_TILES = [
  {
    slug: "shopify",
    icon: "Sh",
    name: "Umzug von Shopify",
    meta: "Import · von wawisys",
    tone: "brand",
  },
  { slug: "claude", icon: "Cl", name: "Claude", meta: "KI · von wawisys", tone: "info" },
  {
    slug: "dhl",
    icon: "DH",
    name: "DHL-Versandlabel",
    meta: "Versand · eingebaut",
    tone: "warning",
  },
  {
    slug: "datev",
    icon: "DA",
    name: "DATEV-Export",
    meta: "Buchhaltung · eingebaut",
    tone: "neutral",
  },
] as const;

const ICON_TONES = {
  brand: "bg-brand-soft text-brand-text",
  info: "bg-info/14 text-info-text",
  warning: "bg-warning/25 text-warning-text",
  neutral: "border border-border bg-surface-2 text-text",
};

export function AppsTeaser() {
  return (
    <Section id="apps" tone="alt">
      <Heading
        title="Erweitern mit Apps"
        lead="Versand, Buchhaltung, Marketing: Apps verbinden sich mit deinem Shop und deiner Warenwirtschaft – mit genau den Rechten, die du freigibst."
      />
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {APP_TILES.map((app) => (
          <li key={app.slug}>
            <Link
              href={`/apps/${app.slug}`}
              className="flex h-full flex-col gap-2 rounded-[14px] border border-border bg-surface p-3.5 hover:border-muted"
            >
              <span
                aria-hidden
                className={`grid size-9 place-items-center rounded-[10px] text-[0.8125rem] font-bold ${ICON_TONES[app.tone]}`}
              >
                {app.icon}
              </span>
              <b>{app.name}</b>
              <small className="text-[0.8125rem] text-muted">{app.meta}</small>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6">
        <Link
          href="/apps"
          className="inline-flex min-h-11 items-center font-medium text-brand-text"
        >
          Alle Apps ansehen →
        </Link>
      </p>
    </Section>
  );
}

export function OpenSource() {
  return (
    <Section id="open-source">
      <div className="grid items-center gap-8 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-[clamp(1.75rem,3vw,2.25rem)] font-semibold tracking-tight">
            Open Source – selbst hosten oder in der wawisys Cloud
          </h2>
          <p className="mb-6 text-muted">
            Der Quellcode von wawisys liegt offen auf GitHub, unter der AGPL-3.0. Du nutzt die
            wawisys Cloud, oder deine IT betreibt wawisys auf dem eigenen Server.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <a href={LINKS.github} className={buttonClass("primary", "px-5")}>
              Quellcode auf GitHub
            </a>
            <a href={LINKS.selfHosting} className={buttonClass("secondary", "px-5")}>
              Anleitung zum Selbsthosten
            </a>
          </div>
        </div>
        <Ticks
          items={[
            "Quellcode offen unter der AGPL-3.0 – du kannst nachsehen, wie wawisys arbeitet",
            "wawisys Cloud: Server, Updates und Backups übernehmen wir",
            "Selbst hosten mit Docker Compose: Verwaltung, Shops, Postgres und Caddy, ohne Tarife und Grenzen",
            "Fragen und Ideen in den GitHub-Discussions, Neuerungen in den Releases",
          ]}
        />
      </div>
    </Section>
  );
}

export function Germany() {
  return (
    <Section>
      <div className="grid items-center gap-8 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-[clamp(1.75rem,3vw,2.25rem)] font-semibold tracking-tight">
            Made &amp; hosted in Germany
          </h2>
          <p className="text-muted">
            wawisys läuft bei mittwald in Deutschland. Deine Daten sind von denen anderer Händler
            auf Datenbank-Ebene getrennt.
          </p>
        </div>
        <Ticks
          items={[
            "Server in Deutschland, kein Tracking auf unserer Website",
            "Shops ohne Tracking – deshalb ohne Cookie-Banner",
            "Claude nur nach deiner Zustimmung",
            "Kunden jederzeit als CSV exportieren, alles Weitere über die API",
          ]}
        />
      </div>
    </Section>
  );
}

export function Faq() {
  return (
    <Section>
      <h2 className="mb-7 text-[clamp(1.75rem,3vw,2.25rem)] font-semibold tracking-tight">
        Häufige Fragen
      </h2>
      <div className="faq flex max-w-176 flex-col gap-2">
        {FAQ.map((item) => (
          <details key={item.q} className="rounded-xl border border-border bg-surface">
            <summary className="flex min-h-13 cursor-pointer items-center justify-between gap-4 px-4.5 font-medium">
              {item.q}
            </summary>
            <p className="px-4.5 pb-4 text-muted">{item.a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}

export function ClosingCta() {
  return (
    <div className="bg-brand py-14 text-brand-contrast">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4">
        <div>
          <h2 className="mb-1.5 text-[clamp(1.75rem,3vw,2.25rem)] font-semibold tracking-tight">
            Bereit für deinen Shop?
          </h2>
          <p>Registrieren, Artikel anlegen, live gehen – heute noch.</p>
        </div>
        <a
          href={LINKS.signup}
          className="inline-flex min-h-11 items-center rounded-control bg-brand-contrast px-5 font-medium text-brand"
        >
          Jetzt starten
        </a>
      </div>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-border bg-surface-2 pt-12 pb-24 text-sm sm:pb-8">
      <div className="mx-auto max-w-6xl px-4">
        <div className="grid grid-cols-2 gap-8 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div className="col-span-2 lg:col-span-1">
            <Link
              href="/"
              aria-label="wawisys – Startseite"
              className="inline-flex min-h-11 items-center"
            >
              <Logo />
            </Link>
            <p className="mt-2.5 text-muted">
              Warenwirtschaft und Shop für kleine Händler, gehostet in Deutschland.
            </p>
          </div>
          {FOOTER.map((col) => (
            <div key={col.title}>
              <h3 className="mb-2.5 font-semibold">{col.title}</h3>
              <ul className="flex flex-col text-muted">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {"href" in link ? (
                      <Link
                        href={link.href}
                        className="inline-flex min-h-11 items-center hover:text-text"
                      >
                        {link.label}
                      </Link>
                    ) : (
                      <span className="inline-flex min-h-8 items-center">{link.label}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap justify-between gap-3 border-t border-border pt-5 text-muted">
          <span>© wawisys</span>
          {/* Widerruf so einfach wie die Einwilligung – nur, wenn Tracking eingeschaltet ist */}
          {trackingActive(trackingSettings()) ? (
            <ConsentSettingsLink className="hover:text-text">
              Cookie-Einstellungen
            </ConsentSettingsLink>
          ) : null}
          <span>Made &amp; hosted in Germany</span>
        </div>
      </div>
    </footer>
  );
}
