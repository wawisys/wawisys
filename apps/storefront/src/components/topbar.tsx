import Link from "next/link";
import {
  Check,
  Clock,
  CreditCard,
  Gift,
  Heart,
  Info,
  Leaf,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Percent,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  Truck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { readableOn } from "@wawisys/db";
import type { Topbar as TopbarData, TopbarIcon } from "@wawisys/db/frame";

const ICONS: Record<Exclude<TopbarIcon, "">, LucideIcon> = {
  truck: Truck,
  package: Package,
  returns: RotateCcw,
  shield: ShieldCheck,
  lock: Lock,
  card: CreditCard,
  phone: Phone,
  mail: Mail,
  chat: MessageCircle,
  clock: Clock,
  pin: MapPin,
  star: Star,
  heart: Heart,
  check: Check,
  percent: Percent,
  gift: Gift,
  leaf: Leaf,
  wrench: Wrench,
  search: Search,
  info: Info,
};

/** So viele Hinweise füllen auch breite Bildschirme, bevor sich die Laufschrift wiederholt */
const MIN_MOVING = 10;

/**
 * Top-Leiste (Q8): kurze Hinweise mit Icon über der Kopfzeile, stehend oder als Laufschrift.
 * Schrift passend zum Hintergrund; bei „weniger Bewegung“ steht das Band (globals.css).
 */
export function Topbar({ topbar, base }: { topbar: TopbarData; base: string }) {
  if (!topbar.enabled || topbar.items.length === 0) return null;
  const style = topbar.background
    ? { background: topbar.background, color: readableOn(topbar.background) }
    : { background: "var(--color-brand)", color: "var(--color-brand-contrast)" };
  const item = (i: TopbarData["items"][number], key: string, copy: boolean) => {
    const Icon = i.icon ? ICONS[i.icon] : null;
    const content = (
      <>
        {Icon ? <Icon aria-hidden className="size-4 shrink-0" /> : null}
        {i.text}
      </>
    );
    const box = "inline-flex min-h-11 items-center gap-2 -my-1.5";
    return (
      <li key={key} aria-hidden={copy || undefined} className={topbar.moving ? "shrink-0" : ""}>
        {i.href ? (
          <Link
            href={i.href.startsWith("/") ? `${base}${i.href}` : i.href}
            prefetch={false}
            tabIndex={copy ? -1 : undefined}
            className={`${box} underline-offset-2 hover:underline`}
          >
            {content}
          </Link>
        ) : (
          <span className={box}>{content}</span>
        )}
      </li>
    );
  };
  if (!topbar.moving)
    return (
      <section
        data-wws="top-leiste"
        aria-label="Hinweise"
        className="text-xs sm:text-sm"
        style={style}
      >
        <ul className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-5 px-4 py-1 sm:gap-x-8 md:justify-between">
          {topbar.items.map((i, n) => item(i, String(n), false))}
        </ul>
      </section>
    );
  const rounds = Math.ceil(MIN_MOVING / topbar.items.length);
  const list = (copy: boolean) => (
    <ul
      aria-hidden={copy || undefined}
      className="flex shrink-0 items-center gap-10 whitespace-nowrap pr-10"
    >
      {Array.from({ length: rounds }, (_, r) =>
        topbar.items.map((i, n) => item(i, `${r}-${n}`, copy || r > 0)),
      )}
    </ul>
  );
  return (
    <section
      data-wws="top-leiste"
      aria-label="Hinweise"
      className="overflow-hidden py-1 text-xs sm:text-sm"
      style={style}
    >
      <div className="shop-marquee flex w-max">
        {list(false)}
        {list(true)}
      </div>
    </section>
  );
}
