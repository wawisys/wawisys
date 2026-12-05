import type { ConsentConfig } from "../schema";
import { activeServices, type ConsentTag } from "../services";

export type { ConsentTag };

/**
 * Inline-Skript für den <head>, VOR allen anderen Tags.
 * Setzt Google Consent Mode v2 auf "denied" und übernimmt sofort eine
 * vorhandene Einwilligung aus dem Cookie (rein clientseitig → cache-sicher).
 */
export function buildConsentHeadScript(cfg: ConsentConfig): string {
  const map: Record<string, { r: boolean; g: string[] }> = {};
  for (const c of cfg.categories) {
    map[c.key] = { r: c.required, g: c.gcm };
  }
  const i = cfg.integrations;
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

  const lines = [
    "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}",
    "(function(){",
    `var n=${json(cfg.general.cookieName)},v=${cfg.general.version},m=${json(map)},gcm=${i.gcmEnabled ? "true" : "false"};`,
    "var c=null;try{var x=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]*)'));if(x){c=JSON.parse(decodeURIComponent(x[1]));if(!c||c.v!==v){c=null;}}}catch(e){c=null;}",
    "window.__wwsConsentEarly=c;",
    "if(!gcm){return;}",
    `gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',functionality_storage:'denied',personalization_storage:'denied',security_storage:'granted',wait_for_update:${i.gcmWaitForUpdate}});`,
    i.gcmAdsDataRedaction ? "gtag('set','ads_data_redaction',true);" : "",
    i.gcmUrlPassthrough ? "gtag('set','url_passthrough',true);" : "",
    "if(c&&c.c){var u={},h=false;for(var k in m){var on=m[k].r||!!c.c[k];for(var j=0;j<m[k].g.length;j++){var s=m[k].g[j];if(on){u[s]='granted';h=true;}else if(u[s]!=='granted'){u[s]='denied';}}}if(h){gtag('consent','update',u);}}",
    "})();",
  ];
  return lines.filter(Boolean).join("\n");
}

/**
 * Optionale Tags der festen Dienste (services.ts) als HTML-Strings.
 * Blockierte Tags tragen type="text/plain" und werden nach Einwilligung aktiviert.
 */
export function buildConsentTags(cfg: ConsentConfig): ConsentTag[] {
  return activeServices(cfg).flatMap((s) => s.tags);
}
