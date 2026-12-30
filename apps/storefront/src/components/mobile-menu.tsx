"use client";

import Link from "next/link";
import { ChevronDown, Menu, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";

export interface MobileMenuLink {
  label: string;
  href: string;
  external: boolean;
  children: MobileMenuLink[];
}

const ROW = "flex min-h-12 items-center px-4 hover:text-brand";
const ext = (l: MobileMenuLink) =>
  l.external ? { target: "_blank", rel: "noopener noreferrer" } : {};

/**
 * Menü auf dem Handy: Knopf in der Kopfzeile, Einträge in einer Seitenleiste, Untermenüs zum
 * Aufklappen. Die Leiste hängt am Shop statt an der Kopfzeile, damit deren eigene Farben (z. B.
 * transparent über dem Banner) nicht durchschlagen. <dialog> bringt Escape und Fokus mit.
 */
export function MobileMenu({
  links,
  accountHref,
  shopName,
}: {
  links: MobileMenuLink[];
  accountHref: string;
  shopName: string;
}) {
  const [root, setRoot] = useState<Element | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!root) return;
    dialog.current?.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [root]);

  const close = () => dialog.current?.close();
  const onClick = (e: MouseEvent<HTMLDialogElement>) => {
    // Neben die Leiste oder auf einen Link getippt
    if (e.target === e.currentTarget || (e.target as Element).closest("a")) close();
  };

  return (
    <>
      <button
        type="button"
        aria-label="Menü öffnen"
        aria-haspopup="dialog"
        aria-expanded={root !== null}
        onClick={(e) => setRoot(e.currentTarget.closest(".shop") ?? document.body)}
        className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center md:hidden"
      >
        <Menu aria-hidden className="size-6" />
      </button>
      {root
        ? createPortal(
            <dialog
              ref={dialog}
              aria-label="Menü"
              onClose={() => setRoot(null)}
              onClick={onClick}
              className="m-0 h-dvh max-h-none w-[85vw] max-w-sm bg-surface p-0 text-text backdrop:bg-ink/50 md:hidden"
            >
              <div className="flex min-h-full flex-col">
                <div className="sticky top-0 flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface pl-4 pr-1">
                  <span className="truncate font-display text-lg font-semibold">{shopName}</span>
                  <button
                    type="button"
                    aria-label="Menü schließen"
                    onClick={close}
                    className="inline-flex size-11 shrink-0 items-center justify-center"
                  >
                    <X aria-hidden className="size-6" />
                  </button>
                </div>
                <nav aria-label="Menü" className="flex-1 py-2">
                  <ul>
                    {links.map((l) => (
                      <li key={`${l.href}-${l.label}`}>
                        {l.children.length > 0 ? (
                          <details className="group">
                            <summary
                              className={`${ROW} cursor-pointer list-none justify-between font-medium [&::-webkit-details-marker]:hidden`}
                            >
                              {l.label}
                              <ChevronDown
                                aria-hidden
                                className="size-5 text-muted transition-transform group-open:rotate-180"
                              />
                            </summary>
                            <ul className="bg-surface-2 py-1 text-sm">
                              {[{ ...l, label: `Alles in „${l.label}“` }, ...l.children].map(
                                (c) => (
                                  <li key={`${c.href}-${c.label}`}>
                                    <Link
                                      href={c.href}
                                      prefetch={false}
                                      className={`${ROW} pl-6`}
                                      {...ext(c)}
                                    >
                                      {c.label}
                                    </Link>
                                  </li>
                                ),
                              )}
                            </ul>
                          </details>
                        ) : (
                          <Link
                            href={l.href}
                            prefetch={false}
                            className={`${ROW} font-medium`}
                            {...ext(l)}
                          >
                            {l.label}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </nav>
                <Link
                  href={accountHref}
                  prefetch={false}
                  className={`${ROW} shrink-0 gap-3 border-t border-border py-2`}
                >
                  <UserRound aria-hidden className="size-5" />
                  Mein Konto
                </Link>
              </div>
            </dialog>,
            root,
          )
        : null}
    </>
  );
}
