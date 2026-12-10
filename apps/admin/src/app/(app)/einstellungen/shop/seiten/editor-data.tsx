"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PickableImage } from "./image-input";

/** Was die Felder des Editors zur Auswahl brauchen – einmal von der Seite geladen */
export interface EditorData {
  images: PickableImage[];
  categories: { id: string; name: string }[];
  /** Ziele für Linkfelder: Startseite, Kategorien, Seiten, Blog … (Artikel per Suche) */
  links: { label: string; href: string }[];
}

const Context = createContext<EditorData>({ images: [], categories: [], links: [] });

export function EditorDataProvider({
  value,
  children,
}: {
  value: EditorData;
  children: ReactNode;
}) {
  return <Context value={value}>{children}</Context>;
}

export const useEditorData = () => useContext(Context);
