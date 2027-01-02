import { SITE_URL } from "@/lib/urls";
import type { BlogPost } from "./types";
import aboKennzahlen from "./posts/abo-kennzahlen";
import abosVerkaufen from "./posts/abos-verkaufen";
import aboFuerBestimmteVarianten from "./posts/abo-fuer-bestimmte-varianten";
import artikelImOnlineShopAnlegen from "./posts/artikel-im-online-shop-anlegen";
import warenwirtschaftSelbstHosten from "./posts/warenwirtschaft-selbst-hosten";
import shopDesignAnpassen from "./posts/shop-design-anpassen";
import bestellungAbwickeln from "./posts/bestellung-abwickeln";
import medienbibliothek from "./posts/medienbibliothek";
import barcodescannerImLager from "./posts/barcodescanner-im-lager";
import ladenhueterVerkaufen from "./posts/ladenhueter-verkaufen";
import rabattaktionPlanen from "./posts/rabattaktion-planen";
import kontaktformularImOnlineShop from "./posts/kontaktformular-im-online-shop";
import sonderangebotAnlegen from "./posts/sonderangebot-anlegen";
import rabattAufMehrereArtikel from "./posts/rabatt-auf-mehrere-artikel";
import streichpreisImOnlineShop from "./posts/streichpreis-im-online-shop";
import produktvideoImOnlineShop from "./posts/produktvideo-im-online-shop";
import ersatzteilPerFotoFinden from "./posts/ersatzteil-per-foto-finden";
import googleAdsConversionTracking from "./posts/google-ads-conversion-tracking";
import markeInProduktdaten from "./posts/marke-in-den-produktdaten";
import alteRechnungenUebernehmen from "./posts/alte-rechnungen-uebernehmen";
import wawisysBlog from "./posts/wawisys-blog";
import claudeVerbinden from "./posts/claude-verbinden";
import cookieBanner from "./posts/cookie-banner";
import datevExport from "./posts/datev-export";
import eRechnungZugferdXrechnung from "./posts/e-rechnung-zugferd-xrechnung";
import gutschriftBeiRuecksendung from "./posts/gutschrift-bei-ruecksendung";
import eigeneDomain from "./posts/eigene-domain";
import einkaufUndWareneingang from "./posts/einkauf-und-wareneingang";
import margeBerechnen from "./posts/marge-berechnen";
import inhaltsseitenUndWeiterleitungen from "./posts/inhaltsseiten-und-weiterleitungen";
import kaufAufRechnungMahnwesen from "./posts/kauf-auf-rechnung-mahnwesen";
import kundenkontoImOnlineShop from "./posts/kundenkonto-im-online-shop";
import b2bPreiseImOnlineShop from "./posts/b2b-preise-im-online-shop";
import lagerplaetzeVerwalten from "./posts/lagerplaetze-verwalten";
import chargenUndMhd from "./posts/chargen-und-mhd";
import amazonAnbindung from "./posts/amazon-anbindung";
import ebayVariantenangebot from "./posts/ebay-variantenangebot";
import ottoAnbindung from "./posts/otto-anbindung";
import ebayAnbindung from "./posts/ebay-anbindung";
import lagerUndMindestbestand from "./posts/lager-und-mindestbestand";
import lieferscheinUndPackliste from "./posts/lieferschein-und-packliste";
import teillieferungImOnlineShop from "./posts/teillieferung-im-online-shop";
import kundengruppenZuordnen from "./posts/kundengruppen-zuordnen";
import groessentabelleImOnlineShop from "./posts/groessentabelle-im-online-shop";
import appInDerWarenwirtschaft from "./posts/app-in-der-warenwirtschaft";
import automatischNachbestellen from "./posts/automatisch-nachbestellen";
import eigeneAppVerbinden from "./posts/eigene-app-verbinden";
import preislisteImportieren from "./posts/preisliste-importieren";
import rabatteAufMarktplaetzen from "./posts/rabatte-auf-marktplaetzen";
import festeStaffelpreise from "./posts/feste-staffelpreise";
import ausverkaufteArtikelImOnlineShop from "./posts/ausverkaufte-artikel-im-online-shop";
import merklisteImOnlineShop from "./posts/merkliste-im-online-shop";
import staffelpreiseImOnlineShop from "./posts/staffelpreise-im-online-shop";
import bestellvorschlagAusAbverkauf from "./posts/bestellvorschlag-aus-abverkauf";
import rueckrufEinerCharge from "./posts/rueckruf-einer-charge";
import lagerwertZumStichtag from "./posts/lagerwert-zum-stichtag";
import lieferantenImportieren from "./posts/lieferanten-importieren";
import chargenImportieren from "./posts/chargen-importieren";
import lieferantenlisteImportieren from "./posts/lieferantenliste-importieren";
import saisonaleNachfrage from "./posts/saisonale-nachfrage";
import verzugszinsenBerechnen from "./posts/verzugszinsen-berechnen";
import setMitVarianten from "./posts/set-mit-varianten";
import teillieferungEbayAmazon from "./posts/teillieferung-bei-ebay-und-amazon";
import grundpreisImOnlineshop from "./posts/grundpreis-im-onlineshop";
import mhdWareVerkaufen from "./posts/mhd-ware-verkaufen";
import mhdWochenangebot from "./posts/mhd-wochenangebot";
import angebotsbanner from "./posts/angebotsbanner";
import angebotsmail from "./posts/angebotsmail";
import automatischesWochenangebot from "./posts/automatisches-wochenangebot";
import mhdWareNachbestellen from "./posts/mhd-ware-nachbestellen";
import preisvorschlaege from "./posts/preisvorschlaege-mit-mindestmarge";
import setsVorproduzieren from "./posts/sets-vorproduzieren";
import medienverwaltung from "./posts/medienverwaltung";
import newsletterDoubleOptIn from "./posts/newsletter-double-opt-in";
import openSourceWarenwirtschaft from "./posts/open-source-warenwirtschaft";
import produktbewertungen from "./posts/produktbewertungen";
import bewertungenInGoogleShopping from "./posts/bewertungen-in-google-shopping";
import shopbewertungen from "./posts/shopbewertungen";
import wawisysRechnung from "./posts/wawisys-rechnung";
import rabattcodes from "./posts/rabattcodes";
import seitenBaukasten from "./posts/seiten-baukasten";
import setsUndStuecklisten from "./posts/sets-und-stuecklisten";
import hauptkeywordFestlegen from "./posts/hauptkeyword-festlegen";
import faqAufProduktseiten from "./posts/faq-auf-produktseiten";
import faqFuerKiSuchmaschinen from "./posts/faq-fuer-ki-suchmaschinen";
import restpostenVerkaufen from "./posts/restposten-verkaufen";
import googleTagManagerEinbinden from "./posts/google-tag-manager-einbinden";
import googleShoppingFeed from "./posts/google-shopping-feed";
import laufschriftImOnlineShop from "./posts/laufschrift-im-online-shop";
import markenseiteImOnlineShop from "./posts/markenseite-im-online-shop";
import ausverkaufteArtikelAusblenden from "./posts/ausverkaufte-artikel-ausblenden";
import seoImOnlineShop from "./posts/seo-im-online-shop";
import kategoriebeschreibungImOnlineShop from "./posts/kategoriebeschreibung-im-online-shop";
import shopAufNoindex from "./posts/shop-auf-noindex-setzen";
import gewaehrleistungslabel from "./posts/gewaehrleistungslabel-online-shop";
import produktUrlAendern from "./posts/produkt-url-aendern";
import sucheNachHerstellernummer from "./posts/suche-nach-herstellernummer";
import sucheImOnlineShop from "./posts/suche-im-online-shop";
import untermenueImOnlineShop from "./posts/untermenue-im-online-shop";
import shopEroeffnen from "./posts/shop-eroeffnen";
import rollenUndRechte from "./posts/rollen-und-rechte";
import shopUmzug from "./posts/shop-umzug";
import versandetikettenSendcloudDhl from "./posts/versandetiketten-sendcloud-dhl";
import warenwirtschaftUndOnlineShop from "./posts/warenwirtschaft-und-online-shop";
import zahlartenImShop from "./posts/zahlarten-im-shop";
import zahlungserinnerungenVorkasse from "./posts/zahlungserinnerungen-vorkasse";

export type { BlogPost, BlogFaq } from "./types";

/*
 * Alle Blogbeiträge. Neuer Beitrag: Datei unter posts/ anlegen und hier eintragen – blog.test.ts
 * prüft die Regeln für Suchmaschinen und KI-Antworten (siehe types.ts).
 */
const ALL: BlogPost[] = [
  aboKennzahlen,
  abosVerkaufen,
  alteRechnungenUebernehmen,
  wawisysBlog,
  claudeVerbinden,
  cookieBanner,
  datevExport,
  eRechnungZugferdXrechnung,
  eigeneDomain,
  einkaufUndWareneingang,
  margeBerechnen,
  gutschriftBeiRuecksendung,
  inhaltsseitenUndWeiterleitungen,
  kaufAufRechnungMahnwesen,
  kundenkontoImOnlineShop,
  b2bPreiseImOnlineShop,
  lagerplaetzeVerwalten,
  chargenUndMhd,
  ebayAnbindung,
  amazonAnbindung,
  ebayVariantenangebot,
  ottoAnbindung,
  bewertungenInGoogleShopping,
  shopbewertungen,
  wawisysRechnung,
  lagerUndMindestbestand,
  lieferscheinUndPackliste,
  teillieferungImOnlineShop,
  kundengruppenZuordnen,
  groessentabelleImOnlineShop,
  appInDerWarenwirtschaft,
  automatischNachbestellen,
  eigeneAppVerbinden,
  preislisteImportieren,
  rabatteAufMarktplaetzen,
  festeStaffelpreise,
  ausverkaufteArtikelImOnlineShop,
  merklisteImOnlineShop,
  staffelpreiseImOnlineShop,
  aboFuerBestimmteVarianten,
  googleAdsConversionTracking,
  markeInProduktdaten,
  bestellvorschlagAusAbverkauf,
  rueckrufEinerCharge,
  lagerwertZumStichtag,
  lieferantenImportieren,
  chargenImportieren,
  lieferantenlisteImportieren,
  saisonaleNachfrage,
  verzugszinsenBerechnen,
  setMitVarianten,
  teillieferungEbayAmazon,
  grundpreisImOnlineshop,
  mhdWareVerkaufen,
  mhdWochenangebot,
  angebotsbanner,
  angebotsmail,
  automatischesWochenangebot,
  mhdWareNachbestellen,
  preisvorschlaege,
  setsVorproduzieren,
  medienverwaltung,
  newsletterDoubleOptIn,
  openSourceWarenwirtschaft,
  produktbewertungen,
  rabattcodes,
  seitenBaukasten,
  setsUndStuecklisten,
  gewaehrleistungslabel,
  sucheNachHerstellernummer,
  sucheImOnlineShop,
  untermenueImOnlineShop,
  produktUrlAendern,
  shopAufNoindex,
  seoImOnlineShop,
  hauptkeywordFestlegen,
  artikelImOnlineShopAnlegen,
  warenwirtschaftSelbstHosten,
  shopDesignAnpassen,
  bestellungAbwickeln,
  medienbibliothek,
  barcodescannerImLager,
  ladenhueterVerkaufen,
  kategoriebeschreibungImOnlineShop,
  rabattAufMehrereArtikel,
  sonderangebotAnlegen,
  streichpreisImOnlineShop,
  rabattaktionPlanen,
  produktvideoImOnlineShop,
  kontaktformularImOnlineShop,
  ersatzteilPerFotoFinden,
  faqAufProduktseiten,
  faqFuerKiSuchmaschinen,
  restpostenVerkaufen,
  googleTagManagerEinbinden,
  googleShoppingFeed,
  laufschriftImOnlineShop,
  markenseiteImOnlineShop,
  ausverkaufteArtikelAusblenden,
  shopEroeffnen,
  rollenUndRechte,
  shopUmzug,
  versandetikettenSendcloudDhl,
  warenwirtschaftUndOnlineShop,
  zahlartenImShop,
  zahlungserinnerungenVorkasse,
];

/** Neueste zuerst; am selben Tag nach Titel, damit die Reihenfolge fest ist */
export const POSTS: readonly BlogPost[] = [...ALL].sort(
  (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "de"),
);

export function getPost(slug: string): BlogPost | undefined {
  return POSTS.find((post) => post.slug === slug);
}

export function postUrl(post: Pick<BlogPost, "slug">): string {
  return `${SITE_URL}/blog/${post.slug}`;
}

/** Verwandte Beiträge in der angegebenen Reihenfolge */
export function relatedPosts(post: BlogPost): BlogPost[] {
  return post.related.flatMap((slug) => getPost(slug) ?? []);
}

const DATE = new Intl.DateTimeFormat("de-DE", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** „22. Dezember 2026“ */
export function formatDate(day: string): string {
  return DATE.format(new Date(`${day}T00:00:00Z`));
}

/** Titel im Browser-Tab und in Suchergebnissen */
export function seoTitle(post: BlogPost): string {
  return post.seoTitle ?? post.title;
}
