import {
  accordionSection,
  blocksOf,
  contactFormSection,
  imageTextSection,
  logosSection,
  newsletterSection,
  promoSection,
  searchSection,
  settingsOf,
  stepsSection,
  testimonialsSection,
  videoSection,
  wordRotatorSection,
} from "@wawisys/db/sections";
import {
  defaultNewsletterConsent,
  normalizeSearch,
  popularLinks,
  searchHref,
  withTenant,
} from "@wawisys/db";
import { parseContent, parseVideoLink, videoPosterUrl, type Inline } from "@wawisys/db/content";
import { pickWidth } from "@wawisys/media/srcset";
import { ConsentEmbed } from "@/components/consent-embed";
import { ContentBody } from "@/components/content-body";
import { Badge, CtaLink, SectionTitle, surface } from "@/components/home/parts";
import { JsonLd } from "@/components/json-ld";
import { Picture } from "@/components/picture";
import { ContactForm } from "@/components/contact-form";
import { NewsletterForm } from "@/components/newsletter-form";
import { SearchForm } from "@/components/search-form";
import { WordRotator } from "@/components/word-rotator";
import { db } from "@/lib/db";
import { altOf, shopHref } from "./data";
import type { Renderer } from "./types";

/*
 * Abschnitte der ersten Liste aus SEITEN-BAUKASTEN.md (Phase W, W4). Die genaue Optik folgt mit Figma;
 * Abstände, Ecken, Schriften und Farben kommen schon jetzt aus dem Theme.
 */

const href = (base: string, link: string) => (link ? shopHref(base, link) : null);

export const renderPromo: Renderer<"promo"> = async (section, { front, base, priority }) => {
  const s = settingsOf(promoSection, section);
  if (!s.title.trim() && !s.text.trim() && !s.image) return null;
  const alt = await altOf(front.shop.tenantId, s.image);
  return (
    <section
      data-wws="aktionsbanner"
      className="shop-card grid overflow-hidden rounded-card md:grid-cols-2"
      style={surface(s.background, "brand")}
    >
      <div
        className={`flex flex-col justify-center gap-4 p-6 md:p-10 ${s.imageSide === "links" ? "md:order-2" : ""}`}
      >
        <Badge text={s.badge} inverted />
        {s.title ? (
          <h2 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">
            {s.title}
          </h2>
        ) : null}
        {s.text ? <p className="max-w-md text-lg opacity-90">{s.text}</p> : null}
        <CtaLink href={href(base, s.ctaLink)} label={s.cta} />
      </div>
      {s.image ? (
        <div className="aspect-[4/3] md:aspect-auto">
          <Picture
            image={s.image}
            alt={alt}
            sizes="(min-width: 768px) 576px, 100vw"
            priority={priority}
            className="size-full object-cover"
          />
        </div>
      ) : null}
    </section>
  );
};

export const renderImageText: Renderer<"image-text"> = async (
  section,
  { front, base, priority },
) => {
  const s = settingsOf(imageTextSection, section);
  if (!s.title.trim() && !s.text.trim() && !s.image) return null;
  const alt = await altOf(front.shop.tenantId, s.image);
  return (
    <section data-wws="bild-text" className="grid items-center gap-6 md:grid-cols-2 md:gap-12">
      {s.image ? (
        <div
          className={`shop-card overflow-hidden rounded-card ${s.imageSide === "rechts" ? "md:order-2" : ""}`}
        >
          <Picture
            image={s.image}
            alt={alt}
            sizes="(min-width: 768px) 576px, 100vw"
            priority={priority}
            className="h-auto w-full object-cover"
          />
        </div>
      ) : null}
      <div className="space-y-4">
        {s.title ? <SectionTitle>{s.title}</SectionTitle> : null}
        {s.text ? (
          <div className="text-lg text-text/90">
            <ContentBody source={s.text} base={base} />
          </div>
        ) : null}
        <CtaLink href={href(base, s.ctaLink)} label={s.cta} />
      </div>
    </section>
  );
};

/**
 * Video (Sprint Q10): Zwei-Klick-Einbettung mit Vorschaubild vom eigenen Server (oder dem eigenen
 * Vorschaubild aus den Medien). Ohne gültigen Link fällt der Abschnitt weg.
 */
export const renderVideo: Renderer<"video"> = async (section, { front, base }) => {
  const s = settingsOf(videoSection, section);
  const video = parseVideoLink(s.video);
  if (!video) return null;
  const poster = s.poster
    ? `/media/${s.poster.basePath}-${pickWidth(s.poster, 1280)}.webp`
    : videoPosterUrl(video.kind, video.id);
  const label = s.title.trim() || (await altOf(front.shop.tenantId, s.poster)) || "Video";
  const text =
    s.title || s.text || s.cta ? (
      <div className="space-y-4">
        {s.title ? <SectionTitle center={s.layout === "gross"}>{s.title}</SectionTitle> : null}
        {s.text ? (
          <div className="text-lg text-text/90">
            <ContentBody source={s.text} base={base} />
          </div>
        ) : null}
        <CtaLink href={href(base, s.ctaLink)} label={s.cta} />
      </div>
    ) : null;
  const player = (
    <div className="shop-card aspect-video overflow-hidden rounded-card">
      <ConsentEmbed kind={video.kind} id={video.id} poster={poster} title={label} fill />
    </div>
  );
  if (s.layout === "neben")
    return (
      <section data-wws="video" className="grid items-center gap-6 md:grid-cols-2 md:gap-12">
        <div className={s.videoSide === "rechts" ? "md:order-2" : ""}>{player}</div>
        {text}
      </section>
    );
  return (
    <section data-wws="video" className="mx-auto max-w-4xl space-y-6">
      {text ? <div className="mx-auto max-w-2xl text-center">{text}</div> : null}
      {player}
    </section>
  );
};

/** Antwort als reiner Text für FAQPage (ohne Formatierung) */
function plainText(source: string): string {
  const inline = (parts: Inline[]) => parts.map((p) => p.text).join("");
  return parseContent(source)
    .map((block) => {
      if (block.type === "h2" || block.type === "h3") return block.text;
      if (block.type === "p") return block.lines.map(inline).join(" ");
      if (block.type === "ul" || block.type === "ol") return block.items.map(inline).join(" ");
      return "";
    })
    .filter(Boolean)
    .join(" ");
}

export const renderAccordion: Renderer<"accordion"> = async (section, { base }) => {
  const s = settingsOf(accordionSection, section);
  const items = blocksOf(accordionSection, section, "item").filter((b) =>
    b.settings.question.trim(),
  );
  if (items.length === 0) return null;
  return (
    <section data-wws="akkordeon" className="mx-auto max-w-3xl space-y-4">
      {s.title ? <SectionTitle center>{s.title}</SectionTitle> : null}
      <div className="divide-y divide-border rounded-card border border-border bg-surface">
        {items.map((item, i) => (
          <details key={item.id} open={s.firstOpen && i === 0} className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 font-medium [&::-webkit-details-marker]:hidden">
              {item.settings.question}
              <span
                aria-hidden
                className="text-xl leading-none text-muted transition-transform group-open:rotate-45"
              >
                +
              </span>
            </summary>
            {item.settings.answer.trim() ? (
              <div className="px-5 pb-5 text-text/90">
                <ContentBody source={item.settings.answer} base={base} />
              </div>
            ) : null}
          </details>
        ))}
      </div>
      {s.faq ? (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: items
              .filter((item) => item.settings.answer.trim())
              .map((item) => ({
                "@type": "Question",
                name: item.settings.question,
                acceptedAnswer: { "@type": "Answer", text: plainText(item.settings.answer) },
              })),
          }}
        />
      ) : null}
    </section>
  );
};

export const renderSteps: Renderer<"steps"> = async (section, { priority }) => {
  const s = settingsOf(stepsSection, section);
  const steps = blocksOf(stepsSection, section, "step").filter(
    (b) => b.settings.title.trim() || b.settings.text.trim(),
  );
  if (steps.length === 0) return null;
  return (
    <section data-wws="schritte" className="space-y-6">
      {s.title ? <SectionTitle center>{s.title}</SectionTitle> : null}
      <ol className="grid gap-6 sm:grid-cols-2 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
        {steps.map((step, i) => (
          <li key={step.id} className="flex flex-col items-center gap-3 text-center">
            {step.settings.image ? (
              <div className="shop-card size-28 overflow-hidden rounded-full">
                <Picture
                  image={step.settings.image}
                  alt=""
                  sizes="112px"
                  priority={priority && i < 3}
                  className="size-full object-cover"
                />
              </div>
            ) : (
              <span
                aria-hidden
                className="grid size-14 place-items-center rounded-full bg-brand font-display text-2xl font-semibold text-brand-contrast"
              >
                {i + 1}
              </span>
            )}
            <h3 className="font-display text-lg font-semibold">
              <span className="sr-only">Schritt {i + 1}: </span>
              {step.settings.title}
            </h3>
            {step.settings.text ? (
              <p className="max-w-xs text-muted">{step.settings.text}</p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
};

export const renderLogos: Renderer<"logos"> = async (section, { base }) => {
  const s = settingsOf(logosSection, section);
  const logos = blocksOf(logosSection, section, "logo").filter(
    (b) => b.settings.image || b.settings.name.trim(),
  );
  if (logos.length === 0) return null;
  const tone = s.muted ? "opacity-60 grayscale transition hover:opacity-100 hover:grayscale-0" : "";
  return (
    <section data-wws="logos" className="space-y-4">
      {s.title ? (
        <p className="text-center text-sm font-medium uppercase tracking-widest text-muted">
          {s.title}
        </p>
      ) : null}
      <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-6">
        {logos.map((logo) => {
          const content = logo.settings.image ? (
            <Picture
              image={logo.settings.image}
              alt={logo.settings.name}
              sizes="160px"
              className={`h-10 w-auto max-w-40 object-contain ${tone}`}
            />
          ) : (
            <span className={`font-display text-xl font-semibold ${tone}`}>
              {logo.settings.name}
            </span>
          );
          const target = href(base, logo.settings.link);
          return (
            <li key={logo.id}>
              {target ? (
                <a
                  href={target}
                  className="flex min-h-11 items-center"
                  {...(target.startsWith("http")
                    ? { rel: "noopener noreferrer", target: "_blank" }
                    : {})}
                >
                  {content}
                </a>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export const renderTestimonials: Renderer<"testimonials"> = async (section) => {
  const s = settingsOf(testimonialsSection, section);
  const quotes = blocksOf(testimonialsSection, section, "quote").filter((b) =>
    b.settings.text.trim(),
  );
  if (quotes.length === 0) return null;
  return (
    <section data-wws="kundenstimmen" className="space-y-6">
      {s.title ? <SectionTitle center>{s.title}</SectionTitle> : null}
      <ul
        tabIndex={0}
        aria-label={s.title || "Kundenstimmen"}
        className="snap-gallery -mx-4 flex gap-4 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0"
      >
        {quotes.map((q) => (
          <li
            key={q.id}
            className="shop-card flex w-[80%] shrink-0 flex-col gap-4 rounded-card border border-border bg-surface p-6 md:w-auto"
          >
            <blockquote className="flex-1 text-lg">„{q.settings.text}“</blockquote>
            {q.settings.name ? (
              <figcaption className="flex items-center gap-3">
                {q.settings.image ? (
                  <Picture
                    image={q.settings.image}
                    alt=""
                    sizes="48px"
                    className="size-12 rounded-full object-cover"
                  />
                ) : null}
                <span>
                  <span className="block font-semibold">{q.settings.name}</span>
                  {q.settings.detail ? (
                    <span className="block text-sm text-muted">{q.settings.detail}</span>
                  ) : null}
                </span>
              </figcaption>
            ) : null}
          </li>
        ))}
      </ul>
      {s.note ? <p className="text-center text-sm text-muted">{s.note}</p> : null}
    </section>
  );
};

export const renderWordRotator: Renderer<"word-rotator"> = async (section, { base }) => {
  const s = settingsOf(wordRotatorSection, section);
  const words = blocksOf(wordRotatorSection, section, "word")
    .map((b) => b.settings.text.trim())
    .filter(Boolean);
  if (words.length === 0 && !s.before.trim()) return null;
  return (
    <section data-wws="wort-wechsler" className="flex flex-col items-center gap-6 py-6 text-center">
      <p className="max-w-full font-display text-3xl font-semibold leading-tight tracking-tight wrap-break-word hyphens-auto sm:text-4xl md:text-6xl">
        {s.before}{" "}
        {words.length > 0 ? (
          <>
            <span className="sr-only">{words.join(", ")}</span>
            <WordRotator words={words} />
          </>
        ) : null}{" "}
        {s.after}
      </p>
      <CtaLink href={href(base, s.ctaLink)} label={s.cta} />
    </section>
  );
};

/** So viele Links unter dem Suchfeld; am Handy höchstens vier in zwei Zeilen */
const MAX_EXAMPLES = 6;
const MAX_EXAMPLES_MOBILE = 4;

export const renderSearch: Renderer<"search"> = async (section, { front, base }) => {
  const s = settingsOf(searchSection, section);
  const own = blocksOf(searchSection, section, "example")
    .map((b) => b.settings.term.trim())
    .filter(Boolean)
    .map((label) => ({ label, href: searchHref(label) }));
  const popular =
    s.examples === "beliebt"
      ? await withTenant(db, front.shop.tenantId, (tx) => popularLinks(tx, MAX_EXAMPLES))
      : [];
  const seen = new Set<string>();
  const examples = [...popular, ...own]
    .filter((l) => {
      const key = normalizeSearch(l.label);
      return seen.has(key) ? false : seen.add(key);
    })
    .slice(0, MAX_EXAMPLES);
  return (
    <section
      data-wws="suche-abschnitt"
      className="shop-card relative z-10 rounded-card px-4 py-8 md:px-10 md:py-10"
      style={surface(s.background, "surface")}
    >
      <div className="mx-auto max-w-3xl space-y-4">
        {s.title ? <SectionTitle>{s.title}</SectionTitle> : null}
        {s.text ? <p className="opacity-90">{s.text}</p> : null}
        <SearchForm
          action={`${base}/suche`}
          large
          placeholder={s.placeholder || undefined}
          className="flex"
          camera={s.camera}
        />
        {examples.length > 0 ? (
          // Höchstens zwei Zeilen (2 × 2 rem); -my hält die Trefferfläche bei 44 px
          <p
            data-wws="suche-beispiele"
            className="flex max-h-16 flex-wrap items-center gap-x-4 overflow-hidden text-sm leading-8"
          >
            {s.examplesLabel ? <span className="opacity-75">{s.examplesLabel}</span> : null}
            {examples.map((l, i) => (
              <a
                key={l.href}
                href={`${base}${l.href}`}
                rel="nofollow"
                className={`-my-1.5 min-h-11 max-w-full items-center font-medium underline-offset-4 hover:underline ${s.background ? "underline" : "text-brand"} ${i < MAX_EXAMPLES_MOBILE ? "inline-flex" : "hidden sm:inline-flex"}`}
              >
                <span className="truncate">{l.label}</span>
              </a>
            ))}
          </p>
        ) : null}
      </div>
    </section>
  );
};

export const renderNewsletter: Renderer<"newsletter"> = async (section, { front, base }) => {
  const s = settingsOf(newsletterSection, section);
  return (
    <section
      data-wws="newsletter"
      className="shop-card flex flex-col items-center gap-4 rounded-card px-6 py-10 text-center md:px-10"
      style={surface(s.background, "surface")}
    >
      {s.title ? (
        <h2 className="font-display text-2xl font-semibold tracking-tight wrap-break-word hyphens-auto md:text-3xl">
          {s.title}
        </h2>
      ) : null}
      {s.text ? <p className="max-w-lg opacity-90">{s.text}</p> : null}
      <NewsletterForm
        cta={s.cta}
        consent={defaultNewsletterConsent(front.shop.name)}
        privacyHref={`${base}/datenschutz`}
      />
    </section>
  );
};

/** Kontaktformular (Sprint W9); die id macht den Abschnitt als Sprungziel (#…) nutzbar */
export const renderContactForm: Renderer<"contact-form"> = async (section, { base }) => {
  const s = settingsOf(contactFormSection, section);
  const topics = blocksOf(contactFormSection, section, "topic")
    .map((b) => b.settings.text.trim())
    .filter((t, i, all) => t && all.indexOf(t) === i);
  return (
    <section
      id={section.id}
      data-wws="kontaktformular"
      className="shop-card flex scroll-mt-24 flex-col items-center gap-4 rounded-card px-6 py-10 md:px-10"
      style={surface(s.background, "surface")}
    >
      {s.title ? (
        <h2 className="text-center font-display text-2xl font-semibold tracking-tight wrap-break-word hyphens-auto md:text-3xl">
          {s.title}
        </h2>
      ) : null}
      {s.text ? <p className="max-w-xl text-center opacity-90">{s.text}</p> : null}
      <ContactForm
        cta={s.cta}
        topicLabel={s.topicLabel}
        topics={topics}
        privacyHref={`${base}/datenschutz`}
      />
    </section>
  );
};
