import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { APPS, findApp, type App } from "@wawisys/apps";
import { AppDetail } from "@wawisys/apps/detail";
import { buttonClass } from "@wawisys/ui";
import { Footer } from "@/components/landing/closing";
import { Header } from "@/components/landing/header";
import { APP_URL } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return APPS.map((app) => ({ slug: app.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const app = findApp((await params).slug);
  if (!app) return {};
  return {
    title: `${app.name} – App`,
    description: app.kurz,
    alternates: { canonical: `/apps/${app.slug}` },
  };
}

/** Öffentlich: Installieren und Benachrichtigen passieren im Backend (Anmeldung nötig) */
function Action({ app }: { app: App }) {
  if (app.status === "builtin") {
    return (
      <a href={`${APP_URL}${app.ziel}`} className={buttonClass("primary")}>
        Im Backend einrichten
      </a>
    );
  }
  if (app.status === "soon") {
    return (
      <a href={`${APP_URL}/apps/${app.slug}`} className={buttonClass("secondary")}>
        Benachrichtigen, wenn verfügbar
      </a>
    );
  }
  return (
    <a href={`${APP_URL}/apps/${app.slug}`} className={buttonClass("primary")}>
      Installieren
    </a>
  );
}

export default async function AppPage({ params }: Props) {
  const app = findApp((await params).slug);
  if (!app) notFound();
  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <AppDetail
          app={app}
          status={app.status}
          actions={<Action app={app} />}
          stickyActions={<Action app={app} />}
        />
      </main>
      <Footer />
    </>
  );
}
