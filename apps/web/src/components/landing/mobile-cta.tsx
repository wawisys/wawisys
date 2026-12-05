"use client";

import { useEffect, useState } from "react";
import { LINKS } from "@/lib/site";

/** Handy: „Jetzt starten“ unten fest, erst wenn der Hero aus dem Bild ist */
export function MobileCta() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const hero = document.getElementById("hero");
    if (!hero) return;
    const observer = new IntersectionObserver(([entry]) => setShow(!entry?.isIntersecting));
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className={`fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 flex transition duration-200 motion-reduce:transition-none sm:hidden ${show ? "opacity-100" : "pointer-events-none translate-y-4 opacity-0"}`}
    >
      <a
        href={LINKS.signup}
        tabIndex={show ? 0 : -1}
        aria-hidden={!show}
        className="inline-flex min-h-12 flex-1 items-center justify-center rounded-control bg-brand font-medium text-brand-contrast shadow-[0_10px_30px_-10px] shadow-text/40"
      >
        Jetzt starten
      </a>
    </div>
  );
}
