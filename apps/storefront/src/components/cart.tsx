"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { formatPrice, formatUnitPrice } from "@wawisys/db/catalog";
import { netPrice, tierNotes } from "@wawisys/db/groups";
import { pickWidth } from "@wawisys/media/srcset";
import { cx } from "@/lib/cx";
import { DiscountField } from "./discount-field";
import {
  offerLineAction,
  setCountryAction,
  setPlanAction,
  setQuantityAction,
} from "@/app/site/[key]/cart-actions";
import type { CartView, CartViewLine } from "@/lib/cart";

/*
 * Warenkorb als Blatt von rechts. Die Daten kommen vom Server (Layout); nach jeder Änderung lädt
 * router.refresh() sie neu – keine zweite Wahrheit im Browser.
 */

const CartContext = createContext<{ open: () => void } | null>(null);

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart außerhalb von CartProvider");
  return context;
}

export function CartProvider({
  cart,
  base,
  taxNote,
  children,
}: {
  cart: CartView;
  base: string;
  taxNote: string;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <CartContext.Provider value={{ open: () => setOpen(true) }}>
      {children}
      {isOpen ? (
        <CartDrawer cart={cart} base={base} taxNote={taxNote} onClose={() => setOpen(false)} />
      ) : null}
    </CartContext.Provider>
  );
}

export function CartButton({ count }: { count: number }) {
  const { open } = useCart();
  return (
    <button
      type="button"
      onClick={open}
      className="relative ml-auto inline-flex size-11 items-center justify-center"
      aria-label={count > 0 ? `Warenkorb, ${count} Artikel` : "Warenkorb, leer"}
    >
      <ShoppingBag aria-hidden className="size-5" />
      {count > 0 ? (
        <span className="absolute right-1 top-1 min-w-5 rounded-full bg-brand px-1 text-center text-xs font-semibold leading-5 text-brand-contrast">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </button>
  );
}

function CartDrawer({
  cart,
  base,
  taxNote,
  onClose,
}: {
  cart: CartView;
  base: string;
  taxNote: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  const change = (fn: () => Promise<void>) =>
    startTransition(async () => {
      await fn();
      router.refresh();
    });

  const { totals } = cart;
  // B2B-Preise (C12): MwSt. der Waren aus den bestellbaren Positionen, Warenwert netto als Rest
  const net = Boolean(cart.priceGroup?.showNet);
  const goodsTax = cart.lines
    .filter((l) => !l.problem)
    .reduce(
      (sum, l) => sum + l.priceGross * l.quantity - netPrice(l.priceGross * l.quantity, l.taxRate),
      0,
    );
  const netSubtotal = totals.subtotal - goodsTax;
  const progress = totals.freeFrom
    ? Math.min(100, Math.round((totals.subtotal / totals.freeFrom) * 100))
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Warenkorb schließen"
        className="absolute inset-0 bg-ink/40"
        onClick={onClose}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Warenkorb"
        className={cx(
          "relative flex h-full w-full max-w-md flex-col bg-surface shadow-xl",
          pending && "opacity-90",
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-display text-xl font-semibold">Warenkorb</h2>
          <button
            type="button"
            aria-label="Schließen"
            className="inline-flex size-11 items-center justify-center"
            onClick={onClose}
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>

        {cart.lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
            <ShoppingBag aria-hidden className="size-10 text-muted" />
            <p className="text-muted">Dein Warenkorb ist leer.</p>
            <Link
              href={`${base}/alle`}
              onClick={onClose}
              className="min-h-11 rounded-button border border-border px-5 py-2.5 text-sm font-medium"
            >
              Weiter einkaufen
            </Link>
          </div>
        ) : (
          <>
            {totals.freeFrom !== null ? (
              <div
                className="space-y-2 border-b border-border px-4 py-3 text-sm"
                aria-live="polite"
              >
                <p>
                  {totals.missingForFree === null ? (
                    <span className="font-medium text-success">
                      Kostenloser Versand – geschafft.
                    </span>
                  ) : (
                    <>
                      Noch{" "}
                      <span className="font-semibold tabular-nums">
                        {formatPrice(totals.missingForFree)}
                      </span>{" "}
                      bis zum kostenlosen Versand.
                    </>
                  )}
                </p>
                <div
                  className="h-2 overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                >
                  <div
                    className="h-full rounded-full bg-brand transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            ) : null}

            <ul className="flex-1 divide-y divide-border overflow-y-auto px-4">
              {cart.lines.map((line) => (
                <li key={line.key} className="flex gap-3 py-4">
                  <Link
                    href={`${base}/produkt/${line.productSlug}`}
                    onClick={onClose}
                    className="size-20 shrink-0 overflow-hidden rounded-control bg-surface-2"
                  >
                    {line.image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- kleines Vorschaubild aus dem Speicher
                      <img
                        src={`/media/${line.image.basePath}-${pickWidth(line.image, 160)}.webp`}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : null}
                  </Link>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{line.productTitle}</p>
                        {line.label ? <p className="text-xs text-muted">{line.label}</p> : null}
                        {line.content ? (
                          <p className="text-xs tabular-nums text-muted">
                            {formatUnitPrice(
                              net ? netPrice(line.priceGross, line.taxRate) : line.priceGross,
                              line.content,
                            )}
                          </p>
                        ) : null}
                        {line.planOptions.length > 1 ? (
                          <label className="mt-1 block text-xs font-medium text-brand">
                            <span className="sr-only">Abo-Intervall für {line.productTitle}</span>
                            <select
                              value={line.sellingPlanId ?? ""}
                              disabled={pending}
                              onChange={(e) =>
                                change(() =>
                                  setPlanAction(line.variantId, line.sellingPlanId, e.target.value),
                                )
                              }
                              className="min-h-11 max-w-full rounded-control border border-border bg-surface px-2"
                            >
                              {line.planOptions.map((p) => (
                                <option key={p.id} value={p.id}>
                                  Im Abo: {p.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : line.subscription ? (
                          <p className="text-xs font-medium text-brand">{line.subscription}</p>
                        ) : null}
                      </div>
                      <p className="text-sm font-semibold tabular-nums">
                        {/* B2B-Preise (C12): Gruppe mit Nettopreisen sieht netto */}
                        {formatPrice(
                          net
                            ? netPrice(line.priceGross * line.quantity, line.taxRate)
                            : line.priceGross * line.quantity,
                        )}
                      </p>
                    </div>
                    {line.offerNote ? (
                      <p className="text-xs font-medium text-brand">{line.offerNote}</p>
                    ) : null}
                    {line.problem ? (
                      <p className="text-xs font-medium text-danger">{line.problem}</p>
                    ) : null}
                    {line.offer?.problem ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          change(() =>
                            offerLineAction(
                              line.offer!.id,
                              line.offer!.problem === "ended" ? "regular" : "confirm",
                            ),
                          )
                        }
                        className="min-h-11 rounded-button border border-border px-3 text-xs font-medium"
                      >
                        {line.offer.problem === "ended"
                          ? "Zum normalen Preis nehmen"
                          : `Neuen Preis ${formatPrice(line.priceGross)} übernehmen`}
                      </button>
                    ) : null}
                    <TierNotes
                      tier={line.tier}
                      show={(p) => formatPrice(net ? netPrice(p, line.taxRate) : p)}
                    />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`${line.productTitle}: eins weniger`}
                        disabled={pending}
                        onClick={() =>
                          change(() =>
                            setQuantityAction(
                              line.variantId,
                              line.quantity - 1,
                              line.sellingPlanId,
                              line.offer?.id ?? null,
                            ),
                          )
                        }
                        className="inline-flex size-11 items-center justify-center rounded-full border border-border"
                      >
                        <Minus aria-hidden className="size-4" />
                      </button>
                      <span className="w-8 text-center text-sm tabular-nums" aria-label="Menge">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`${line.productTitle}: eins mehr`}
                        disabled={pending || line.quantity >= line.stock}
                        onClick={() =>
                          change(() =>
                            setQuantityAction(
                              line.variantId,
                              line.quantity + 1,
                              line.sellingPlanId,
                              line.offer?.id ?? null,
                            ),
                          )
                        }
                        className="inline-flex size-11 items-center justify-center rounded-full border border-border disabled:opacity-40"
                      >
                        <Plus aria-hidden className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`${line.productTitle} entfernen`}
                        disabled={pending}
                        onClick={() =>
                          change(() =>
                            setQuantityAction(
                              line.variantId,
                              0,
                              line.sellingPlanId,
                              line.offer?.id ?? null,
                            ),
                          )
                        }
                        className="ml-auto inline-flex size-11 items-center justify-center text-muted hover:text-danger"
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <div className="space-y-3 border-t border-border px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-sm">
              <label className="flex items-center justify-between gap-3">
                <span>Lieferland</span>
                <select
                  value={cart.country}
                  disabled={pending}
                  onChange={(e) => change(() => setCountryAction(e.target.value))}
                  className="min-h-10 rounded-button border border-border bg-surface px-3"
                >
                  {cart.countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <DiscountField discount={cart.discount} />
              <dl className="space-y-1">
                {net ? (
                  <>
                    <div className="flex justify-between">
                      <dt>Warenwert netto</dt>
                      <dd className="tabular-nums">{formatPrice(netSubtotal)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>zzgl. MwSt.</dt>
                      <dd className="tabular-nums">{formatPrice(goodsTax)}</dd>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <dt>Zwischensumme</dt>
                    <dd className="tabular-nums">{formatPrice(totals.subtotal)}</dd>
                  </div>
                )}
                {totals.setupFees > 0 ? (
                  <div className="flex justify-between text-muted">
                    <dt>darin Einrichtungsgebühr Abo</dt>
                    <dd className="tabular-nums">{formatPrice(totals.setupFees)}</dd>
                  </div>
                ) : null}
                {cart.discount && cart.discount.amount > 0 ? (
                  <div className="flex justify-between text-success">
                    <dt>Rabatt ({cart.discount.code})</dt>
                    <dd className="tabular-nums">{formatPrice(-cart.discount.amount)}</dd>
                  </div>
                ) : null}
                {cart.ships ? (
                  <div className="flex justify-between">
                    <dt>Versand{cart.zoneName ? ` (${cart.zoneName})` : ""}</dt>
                    <dd className="tabular-nums">
                      {totals.shipping === null
                        ? "kein Versand"
                        : totals.shipping === 0
                          ? "kostenlos"
                          : formatPrice(totals.shipping)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                  <dt>Gesamt</dt>
                  <dd className="tabular-nums">
                    {totals.total === null ? "–" : formatPrice(totals.total)}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-muted">{taxNote}</p>
              {totals.shipping === null ? (
                <p className="text-xs text-danger">In dieses Land versenden wir leider nicht.</p>
              ) : null}
              {totals.total === null || cart.lines.some((l) => l.problem) ? (
                <button
                  type="button"
                  disabled
                  className="shop-button min-h-12 w-full rounded-button font-medium disabled:opacity-60"
                >
                  Zur Kasse
                </button>
              ) : (
                <Link
                  href={`${base}/kasse`}
                  onClick={onClose}
                  className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium"
                >
                  Zur Kasse
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Staffelpreis (C14): angewandte Stufe und nächste Stufe */
function TierNotes({
  tier,
  show,
}: {
  tier: CartViewLine["tier"];
  show: (gross: number) => string;
}) {
  const notes = tierNotes(tier, show);
  return (
    <>
      {notes.applied ? <p className="text-xs font-medium text-brand">{notes.applied}</p> : null}
      {notes.next ? <p className="text-xs text-muted">{notes.next}</p> : null}
    </>
  );
}
