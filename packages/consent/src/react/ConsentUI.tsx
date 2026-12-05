"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { ConsentDesign } from "../schema";
import { useConsent } from "./ConsentProvider";

function hexToRgba(hex: string, opacity: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${opacity / 100})`;
}

/** CSS-Variablen aus dem Design (für Admin-Vorschau und Shop identisch). */
export function consentCssVars(d: ConsentDesign): CSSProperties {
  const c = d.colors;
  return {
    "--wwsc-bg": c.bg,
    "--wwsc-text": c.text,
    "--wwsc-link": c.link,
    "--wwsc-border": c.border,
    "--wwsc-primary-bg": c.primaryBg,
    "--wwsc-primary-text": c.primaryText,
    "--wwsc-sec-bg": c.secondaryBg,
    "--wwsc-sec-text": c.secondaryText,
    "--wwsc-sec-bd": c.secondaryBorder,
    "--wwsc-nav-bg": c.navBg,
    "--wwsc-nav-text": c.navText,
    "--wwsc-nav-active": c.navActiveBg,
    "--wwsc-indicator": c.indicator,
    "--wwsc-accent": c.accent,
    "--wwsc-toggle-on": c.toggleOn,
    "--wwsc-toggle-off": c.toggleOff,
    "--wwsc-always": c.alwaysActive,
    "--wwsc-overlay": hexToRgba(c.overlay, d.overlayOpacity),
    "--wwsc-font": d.fontFamily.trim() || "inherit",
    "--wwsc-fs": `${d.fontSize}px`,
    "--wwsc-btn-h": `${d.btnHeight}px`,
    "--wwsc-btn-r": `${d.btnRadius}px`,
    "--wwsc-btn-ls": `${d.btnLetterSpacing}px`,
    "--wwsc-btn-tt": d.btnUppercase ? "uppercase" : "none",
    "--wwsc-h-tt": d.headingUppercase ? "uppercase" : "none",
    "--wwsc-modal-w": `${d.modalWidth}px`,
    "--wwsc-modal-h": `${d.modalHeight}px`,
    "--wwsc-modal-r": `${d.modalRadius}px`,
    "--wwsc-banner-w": d.bannerMaxWidth ? `${d.bannerMaxWidth}px` : "100%",
    "--wwsc-logo-w": `${d.logoWidth}px`,
  } as CSSProperties;
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p, i) => (
          <p key={i}>{p}</p>
        ))}
    </>
  );
}

export interface ConsentUIProps {
  /** Shop-Name als Text-Fallback, wenn kein Logo hinterlegt ist. */
  shopName?: string;
}

export function ConsentUI({ shopName = "" }: ConsentUIProps) {
  const {
    config,
    ready,
    bannerOpen,
    centerOpen,
    choices,
    openCenter,
    closeCenter,
    save,
    acceptAll,
    rejectAll,
  } = useConsent();
  const { design: d, texts: t, categories } = config;
  const uid = useId().replace(/:/g, "");
  const [tab, setTab] = useState<string>("intro");
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const boxRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<Element | null>(null);

  // Center öffnen: Entwurf aus aktueller Auswahl, Fokus setzen, Scroll sperren.
  useEffect(() => {
    const html = document.documentElement;
    if (centerOpen) {
      lastFocus.current = document.activeElement;
      const init: Record<string, boolean> = {};
      for (const c of categories) init[c.key] = c.required || !!choices?.[c.key];
      setDraft(init);
      setTab("intro");
      html.classList.add("wwsc-locked");
      requestAnimationFrame(() =>
        navRef.current?.querySelector<HTMLButtonElement>('[role="tab"]')?.focus(),
      );
    } else {
      html.classList.remove("wwsc-locked");
      if (lastFocus.current instanceof HTMLElement && document.contains(lastFocus.current)) {
        lastFocus.current.focus();
      }
    }
    return () => html.classList.remove("wwsc-locked");
    // Absichtlich nur beim Öffnen (Abhängigkeiten bewusst unvollständig)
  }, [centerOpen]);

  useEffect(() => {
    if (bannerOpen && d.bannerOverlay) {
      document.documentElement.classList.add("wwsc-locked");
      return () => document.documentElement.classList.remove("wwsc-locked");
    }
    return undefined;
  }, [bannerOpen, d.bannerOverlay]);

  if (!ready) return null;

  const tabs = [
    { key: "intro", title: t.introTitle },
    ...categories.map((c) => ({ key: c.key, title: c.title })),
  ];

  const selectTab = (key: string, focus = false) => {
    setTab(key);
    const btn = navRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${key}"]`);
    if (btn && focus) btn.focus();
    const nav = navRef.current;
    if (btn && nav && nav.scrollWidth > nav.clientWidth) {
      const l = btn.offsetLeft;
      const r = l + btn.offsetWidth;
      if (l < nav.scrollLeft) nav.scrollLeft = l;
      else if (r > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = r - nav.clientWidth;
    }
  };

  const onNavKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    let i = tabs.findIndex((x) => x.key === tab);
    if (e.key === "ArrowDown" || e.key === "ArrowRight") i = (i + 1) % tabs.length;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") i = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") i = 0;
    else i = tabs.length - 1;
    selectTab(tabs[i]!.key, true);
  };

  const onModalKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeCenter();
      return;
    }
    if (e.key !== "Tab" || !boxRef.current) return;
    const f = Array.from(
      boxRef.current.querySelectorAll<HTMLElement>(
        'a[href], button, input, summary, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((n) => !(n as HTMLButtonElement).disabled && n.offsetParent !== null);
    if (!f.length) return;
    const first = f[0]!;
    const last = f[f.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const rootClass = [
    "wwsc-root",
    `wwsc--banner-${d.position}`,
    `wwsc--banner-${d.bannerLayout}`,
    `wwsc--btns-${d.centerButtons}`,
    d.bannerBorder ? "wwsc--banner-line" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClass} style={consentCssVars(d)} data-nosnippet="">
      {bannerOpen && !centerOpen && d.bannerOverlay ? <div className="wwsc-overlay" /> : null}

      {bannerOpen && !centerOpen ? (
        <section
          className="wwsc-banner"
          role="region"
          aria-label={t.btnSettings}
          aria-describedby={`${uid}-text`}
        >
          <div className="wwsc-banner__inner">
            <div className="wwsc-banner__text" id={`${uid}-text`}>
              {t.bannerText}
              {t.policyLabel && t.policyUrl ? (
                <>
                  {" "}
                  <a className="wwsc-link wwsc-link--strong" href={t.policyUrl}>
                    {t.policyLabel}
                  </a>
                </>
              ) : null}
            </div>
            <div className="wwsc-banner__actions">
              <button type="button" className="wwsc-btn wwsc-btn--secondary" onClick={openCenter}>
                {t.btnSettings}
              </button>
              <button type="button" className="wwsc-btn wwsc-btn--primary" onClick={rejectAll}>
                {t.btnReject}
              </button>
              <button type="button" className="wwsc-btn wwsc-btn--primary" onClick={acceptAll}>
                {t.btnAccept}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {centerOpen ? (
        <div
          className="wwsc-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${uid}-title`}
          onKeyDown={onModalKey}
        >
          <div className="wwsc-modal__box" ref={boxRef} tabIndex={-1}>
            <header className="wwsc-modal__head">
              {d.logoUrl ? (
                // Einfaches img: Logo-Adresse aus der Konfiguration, kein Next-Image-Loader
                <img className="wwsc-logo" src={d.logoUrl} alt={shopName} />
              ) : shopName ? (
                <span className="wwsc-logo wwsc-logo--text">{shopName}</span>
              ) : null}
              <h2 className="wwsc-modal__title" id={`${uid}-title`}>
                {t.centerTitle}
              </h2>
              {d.showClose ? (
                <button
                  type="button"
                  className="wwsc-close"
                  aria-label={t.labelClose}
                  onClick={closeCenter}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path
                      d="M5 5l14 14M19 5L5 19"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      fill="none"
                    />
                  </svg>
                </button>
              ) : null}
            </header>

            <div className="wwsc-modal__body">
              <div
                className="wwsc-nav"
                role="tablist"
                aria-orientation="vertical"
                ref={navRef}
                onKeyDown={onNavKey}
              >
                {tabs.map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    role="tab"
                    data-tab={x.key}
                    id={`${uid}-tab-${x.key}`}
                    aria-controls={`${uid}-panel-${x.key}`}
                    aria-selected={tab === x.key}
                    tabIndex={tab === x.key ? 0 : -1}
                    className={`wwsc-nav__item${tab === x.key ? " is-active" : ""}`}
                    onClick={() => selectTab(x.key)}
                  >
                    {x.title}
                  </button>
                ))}
              </div>

              <div className="wwsc-panels">
                {tab === "intro" ? (
                  <div
                    className="wwsc-panel"
                    role="tabpanel"
                    id={`${uid}-panel-intro`}
                    aria-labelledby={`${uid}-tab-intro`}
                  >
                    <div className="wwsc-panel__head">
                      <h3 className="wwsc-panel__title">{t.introTitle}</h3>
                    </div>
                    <div className="wwsc-panel__desc">
                      <Paragraphs text={t.introText} />
                      {t.introLinkLabel && t.introLinkUrl ? (
                        <p>
                          <a className="wwsc-link" href={t.introLinkUrl}>
                            {t.introLinkLabel}
                          </a>
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {categories
                  .filter((c) => c.key === tab)
                  .map((c) => (
                    <div
                      key={c.key}
                      className="wwsc-panel"
                      role="tabpanel"
                      id={`${uid}-panel-${c.key}`}
                      aria-labelledby={`${uid}-tab-${c.key}`}
                    >
                      <div className="wwsc-panel__head">
                        <h3 className="wwsc-panel__title" id={`${uid}-title-${c.key}`}>
                          {c.title}
                        </h3>
                        {c.required ? (
                          <span className="wwsc-always">{t.labelAlways}</span>
                        ) : (
                          <label className="wwsc-switch">
                            <span className="wwsc-switch__state" aria-hidden="true">
                              {draft[c.key] ? t.labelActive : t.labelInactive}
                            </span>
                            <input
                              type="checkbox"
                              role="switch"
                              className="wwsc-switch__input"
                              aria-labelledby={`${uid}-title-${c.key}`}
                              aria-checked={!!draft[c.key]}
                              checked={!!draft[c.key]}
                              onChange={(e) =>
                                setDraft((prev) => ({ ...prev, [c.key]: e.target.checked }))
                              }
                            />
                            <span className="wwsc-switch__track" aria-hidden="true">
                              <span className="wwsc-switch__knob" />
                            </span>
                          </label>
                        )}
                      </div>
                      <div className="wwsc-panel__desc">
                        <Paragraphs text={c.description} />
                      </div>
                      <details className="wwsc-details">
                        <summary>{t.labelDetails}</summary>
                        {c.services.length === 0 ? (
                          <p className="wwsc-empty">{t.labelNoServices}</p>
                        ) : (
                          <ul className="wwsc-services">
                            {c.services.map((s, i) => (
                              <li className="wwsc-service" key={`${s.name}-${i}`}>
                                <strong className="wwsc-service__name">{s.name}</strong>
                                <dl>
                                  {s.provider ? (
                                    <>
                                      <dt>{t.thProvider}</dt>
                                      <dd>{s.provider}</dd>
                                    </>
                                  ) : null}
                                  {s.purpose ? (
                                    <>
                                      <dt>{t.thPurpose}</dt>
                                      <dd>{s.purpose}</dd>
                                    </>
                                  ) : null}
                                  {s.cookies ? (
                                    <>
                                      <dt>{t.thCookies}</dt>
                                      <dd>
                                        <code>{s.cookies}</code>
                                      </dd>
                                    </>
                                  ) : null}
                                  {s.duration ? (
                                    <>
                                      <dt>{t.thDuration}</dt>
                                      <dd>{s.duration}</dd>
                                    </>
                                  ) : null}
                                  {s.privacyUrl ? (
                                    <>
                                      <dt>{t.thPrivacy}</dt>
                                      <dd>
                                        <a
                                          className="wwsc-link"
                                          href={s.privacyUrl}
                                          target="_blank"
                                          rel="noopener nofollow"
                                        >
                                          {safeHost(s.privacyUrl)}
                                        </a>
                                      </dd>
                                    </>
                                  ) : null}
                                </dl>
                              </li>
                            ))}
                          </ul>
                        )}
                      </details>
                    </div>
                  ))}
              </div>
            </div>

            <footer className="wwsc-modal__foot">
              <button
                type="button"
                className="wwsc-btn wwsc-btn--primary"
                onClick={() => save(draft, "custom")}
              >
                {t.btnSave}
              </button>
              <button type="button" className="wwsc-btn wwsc-btn--primary" onClick={rejectAll}>
                {t.btnRejectAll}
              </button>
              <button type="button" className="wwsc-btn wwsc-btn--primary" onClick={acceptAll}>
                {t.btnAcceptAll}
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      {d.showFloating && !bannerOpen && !centerOpen ? (
        <button
          type="button"
          className={`wwsc-fab wwsc-fab--${d.floatingPosition}`}
          aria-label={t.floatingLabel}
          title={t.floatingLabel}
          onClick={openCenter}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M12 3a9 9 0 1 0 9 9 4 4 0 0 1-4-4 4 4 0 0 1-4-4 1 1 0 0 0-1-1z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <circle cx="8.5" cy="11" r="1.1" fill="currentColor" />
            <circle cx="12" cy="16" r="1.1" fill="currentColor" />
            <circle cx="15.5" cy="13" r="1" fill="currentColor" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Link zum Widerruf, z. B. im Footer: <ConsentSettingsLink /> */
export function ConsentSettingsLink({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const { openCenter, config } = useConsent();
  return (
    <a
      href="#cookie-einstellungen"
      role="button"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        openCenter();
      }}
    >
      {children ?? config.texts.floatingLabel}
    </a>
  );
}
