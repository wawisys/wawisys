"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { buttonClass } from "@wawisys/ui";
import { FOOTER, LINKS } from "@/lib/site";

/*
 * Handy und Tablet (unter lg): Burger-Menü statt „Jetzt starten“ im Kopf. Es zeigt dieselben
 * Gruppen wie der Footer (lib/site.ts → FOOTER), dazu Anmelden und Jetzt starten. Schließt mit
 * Escape, beim Antippen eines Links und beim Seitenwechsel. Das Panel hängt absolut am Kopf –
 * fixed ginge nicht, weil backdrop-blur am Kopf einen eigenen Bezugsrahmen bildet.
 */
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const pathname = usePathname();
  const panelId = useId();

  // Seitenwechsel schließt das Menü (ohne Effekt: offen gilt nur für die Seite, auf der es aufging)
  const visible = open && openedOn === pathname;

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [visible]);

  const close = () => setOpen(false);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-expanded={visible}
        aria-controls={panelId}
        aria-label={visible ? "Menü schließen" : "Menü öffnen"}
        onClick={() => {
          setOpenedOn(pathname);
          setOpen(!visible);
        }}
        className="grid size-11 place-items-center rounded-control border border-border bg-surface text-text"
      >
        <span aria-hidden className="relative block h-3.5 w-5">
          <span
            className={`absolute left-0 h-0.5 w-5 rounded-full bg-current transition motion-reduce:transition-none ${visible ? "top-1.5 rotate-45" : "top-0"}`}
          />
          <span
            className={`absolute top-1.5 left-0 h-0.5 w-5 rounded-full bg-current transition-opacity motion-reduce:transition-none ${visible ? "opacity-0" : ""}`}
          />
          <span
            className={`absolute left-0 h-0.5 w-5 rounded-full bg-current transition motion-reduce:transition-none ${visible ? "top-1.5 -rotate-45" : "top-3"}`}
          />
        </span>
      </button>

      <nav
        id={panelId}
        aria-label="Menü"
        hidden={!visible}
        className="absolute inset-x-0 top-full z-30 h-[calc(100dvh-3.75rem)] overflow-y-auto border-t border-border bg-surface px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-6">
          <div className="grid grid-cols-2 gap-2">
            <a href={LINKS.login} className={buttonClass("secondary", "justify-center")}>
              Anmelden
            </a>
            <a href={LINKS.signup} className={buttonClass("primary", "justify-center")}>
              Jetzt starten
            </a>
          </div>
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            {FOOTER.map((col) => (
              <div key={col.title}>
                <h2 className="mb-1 text-sm font-semibold">{col.title}</h2>
                <ul className="flex flex-col text-muted">
                  {col.links.map((link) => (
                    <li key={link.label}>
                      {"href" in link ? (
                        <Link
                          href={link.href}
                          onClick={close}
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
        </div>
      </nav>
    </div>
  );
}
