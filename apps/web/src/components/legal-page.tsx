import type { ReactNode } from "react";
import { Footer } from "./landing/closing";
import { Header } from "./landing/header";

/** Rahmen für Impressum und Datenschutz: Kopf, schmale Textspalte, Footer */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl px-4 py-16">
        <h1 className="mb-8 text-4xl font-semibold tracking-tight">{title}</h1>
        <div className="flex flex-col gap-4 text-muted [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-text">
          {children}
        </div>
      </main>
      <Footer />
    </>
  );
}
