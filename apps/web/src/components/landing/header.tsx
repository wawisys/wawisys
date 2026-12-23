import Link from "next/link";
import { buttonClass } from "@wawisys/ui";
import { LINKS, NAV } from "@/lib/site";
import { MobileMenu } from "./mobile-menu";
import { Logo } from "./parts";

export function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-15 max-w-6xl items-center gap-6 px-4">
        <Link href="/" aria-label="wawisys – Startseite" className="flex min-h-11 items-center">
          <Logo />
        </Link>
        <nav aria-label="Hauptnavigation" className="hidden gap-5 text-sm text-muted lg:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="hover:text-text">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <a href={LINKS.login} className={buttonClass("secondary", "hidden lg:inline-flex")}>
            Anmelden
          </a>
          <a href={LINKS.signup} className={buttonClass("primary", "hidden lg:inline-flex")}>
            Jetzt starten
          </a>
          {/* Unter lg: Burger-Menü mit den Footer-Gruppen statt „Jetzt starten“ */}
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
