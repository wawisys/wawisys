import type { ConsentConfig } from "../schema";
import { buildConsentHeadScript, buildConsentTags } from "../core/head-script";

/**
 * Server-Komponenten (kein 'use client'): im <head> des Shop-Layouts rendern.
 *
 *   <head>
 *     <ConsentHead config={config} nonce={nonce} />
 *   </head>
 */
export function ConsentHead({ config, nonce }: { config: ConsentConfig; nonce?: string }) {
  if (!config.enabled) return null;
  return (
    <>
      <script
        id="wws-consent-gcm"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: buildConsentHeadScript(config) }}
      />
      {buildConsentTags(config).map((tag) => (
        <ConsentScript
          key={tag.id}
          id={tag.id}
          category={tag.category}
          src={tag.src}
          inline={tag.inline}
          nonce={nonce}
        />
      ))}
    </>
  );
}

export interface ConsentScriptProps {
  /** Kategorie-ID (z. B. "marketing"). null = immer laden. */
  category: string | null;
  src?: string;
  inline?: string;
  id?: string;
  nonce?: string;
  async?: boolean;
  /** Original-Typ, falls nicht klassisches JS (z. B. "module"). */
  type?: string;
}

/**
 * Drittanbieter-Skript, das erst nach Einwilligung ausgeführt wird.
 * Wird als type="text/plain" ausgeliefert und von der Runtime aktiviert.
 *
 *   <ConsentScript category="marketing" src="https://static.klaviyo.com/onsite/js/klaviyo.js?company_id=XYZ" />
 */
export function ConsentScript({
  category,
  src,
  inline,
  id,
  nonce,
  async,
  type,
}: ConsentScriptProps) {
  if (!category) {
    return inline ? (
      <script id={id} nonce={nonce} type={type} dangerouslySetInnerHTML={{ __html: inline }} />
    ) : (
      <script id={id} nonce={nonce} src={src} async={async} type={type} />
    );
  }
  const attrs = {
    id,
    nonce,
    type: "text/plain",
    "data-consent-category": category,
    ...(type ? { "data-consent-type": type } : {}),
  };
  return inline ? (
    <script {...attrs} dangerouslySetInnerHTML={{ __html: inline }} />
  ) : (
    <script {...attrs} src={src} async={async} />
  );
}
