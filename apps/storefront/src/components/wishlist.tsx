"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { setWishlistAction } from "@/app/site/[key]/wishlist-actions";
import { cx } from "@/lib/cx";

/*
 * Merkliste (Sprint C13): Herz auf Kacheln und Produktseite, Herz mit Anzahl in der Kopfzeile.
 * Die gemerkten IDs kommen vom Server (Layout); Klicks ändern sie sofort und speichern im
 * Hintergrund – schlägt das fehl, springt das Herz zurück und nennt den Grund.
 */

type WishlistContextValue = {
  saved: Set<string>;
  toggle: (productId: string) => Promise<string | null>;
};

const WishlistContext = createContext<WishlistContextValue | null>(null);

export function WishlistProvider({
  initial,
  enabled = true,
  children,
}: {
  initial: string[];
  /** Aus im Seiten-Editor: dort keine Herzen */
  enabled?: boolean;
  children: ReactNode;
}) {
  const [saved, setSaved] = useState(() => new Set(initial));
  // Neue Daten vom Server (Anmeldung, Seitenwechsel) übernehmen – ohne Effekt, während des Renderns
  const signature = initial.join(",");
  const [seen, setSeen] = useState(signature);
  if (signature !== seen) {
    setSeen(signature);
    setSaved(new Set(initial));
  }
  const router = useRouter();
  const toggle = async (productId: string) => {
    const next = !saved.has(productId);
    const flip = (on: boolean) =>
      setSaved((current) => {
        const copy = new Set(current);
        if (on) copy.add(productId);
        else copy.delete(productId);
        return copy;
      });
    flip(next);
    const result = await setWishlistAction(productId, next);
    if (!result.ok) {
      flip(!next);
      return result.error;
    }
    // Die Seite „Merkliste“ zeigt die Kacheln vom Server – dort neu laden
    if (window.location.pathname.endsWith("/merkliste")) router.refresh();
    return null;
  };
  if (!enabled) return children;
  return <WishlistContext.Provider value={{ saved, toggle }}>{children}</WishlistContext.Provider>;
}

/** Herz zum Merken. Ohne Provider (z. B. im Seiten-Editor) erscheint es nicht. */
export function WishlistButton({
  productId,
  title,
  className,
}: {
  productId: string;
  title: string;
  className?: string;
}) {
  const context = useContext(WishlistContext);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!context) return null;
  const on = context.saved.has(productId);
  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        aria-label={on ? `„${title}“ von der Merkliste nehmen` : `„${title}“ merken`}
        title={on ? "Von der Merkliste nehmen" : "Merken"}
        disabled={pending}
        onClick={(event) => {
          // Auf Kacheln liegt das Herz über dem Link – nicht zur Produktseite springen
          event.preventDefault();
          event.stopPropagation();
          start(async () => setError(await context.toggle(productId)));
        }}
        className={cx(
          "inline-flex size-11 items-center justify-center rounded-full border border-border bg-surface/90 text-text backdrop-blur transition hover:text-brand",
          className,
        )}
      >
        <Heart aria-hidden className={cx("size-5", on && "fill-current text-brand")} />
      </button>
      {error ? (
        <span role="alert" className="sr-only">
          {error}
        </span>
      ) : null}
    </>
  );
}

/** Kopfzeile: Herz zur Merkliste, mit Anzahl */
export function WishlistLink({ href }: { href: string }) {
  const context = useContext(WishlistContext);
  const count = context?.saved.size ?? 0;
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={count > 0 ? `Merkliste, ${count} Artikel` : "Merkliste"}
      className="relative inline-flex size-11 items-center justify-center"
    >
      <Heart aria-hidden className="size-5" />
      {count > 0 ? (
        <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-brand px-1 text-center text-xs font-semibold leading-5 text-brand-contrast tabular-nums">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
