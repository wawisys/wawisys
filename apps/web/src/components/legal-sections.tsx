import type { LegalSection } from "@wawisys/legal";

/** Abschnitte aus @wawisys/legal als Überschrift, Absätze und Liste */
export function LegalSections({ sections }: { sections: LegalSection[] }) {
  return sections.map((section) => (
    <section key={section.title} className="flex flex-col gap-3">
      <h2>{section.title}</h2>
      {section.paragraphs.map((text) => (
        <p key={text}>{text}</p>
      ))}
      {section.items ? (
        <ul className="list-disc space-y-1 pl-5">
          {section.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}
    </section>
  ));
}
