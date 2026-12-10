"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { EditorMessage } from "@/lib/editor";

/*
 * Verbindung zum Seiten-Editor im Admin (Phase W), nur im Editor-Modus geladen. Klick auf einen
 * Abschnitt wählt ihn im Editor; der Editor meldet „neu laden“ nach dem Speichern und „hervorheben“
 * beim Wählen im Baum. Nachrichten nur vom und zum Admin-Origin. Links und Formulare führen im
 * Editor nirgendwohin – sonst verlöre der Rahmen den Entwurf.
 */
export function EditorBridge({ adminOrigin }: { adminOrigin: string }) {
  const router = useRouter();

  useEffect(() => {
    document.documentElement.dataset.editor = "";
    const send = (message: EditorMessage) => window.parent.postMessage(message, adminOrigin);
    let highlighted: HTMLElement | null = null;
    const highlight = (id: string | null, scroll: boolean) => {
      highlighted?.removeAttribute("data-editor-active");
      highlighted = id
        ? document.querySelector<HTMLElement>(`[data-section="${CSS.escape(id)}"]`)
        : null;
      highlighted?.setAttribute("data-editor-active", "");
      if (scroll) highlighted?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest("a, button, form")) event.preventDefault();
      const section = target?.closest<HTMLElement>("[data-section]");
      if (section?.dataset.section) {
        event.preventDefault();
        highlight(section.dataset.section, false);
        send({ type: "wws:select", id: section.dataset.section });
      }
    };
    const onSubmit = (event: SubmitEvent) => event.preventDefault();
    const onMessage = (event: MessageEvent<EditorMessage>) => {
      if (event.origin !== adminOrigin || event.source !== window.parent) return;
      const data = event.data;
      if (data?.type === "wws:refresh") router.refresh();
      if (data?.type === "wws:highlight") highlight(data.id, true);
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("message", onMessage);
      delete document.documentElement.dataset.editor;
    };
  }, [adminOrigin, router]);

  return null;
}
