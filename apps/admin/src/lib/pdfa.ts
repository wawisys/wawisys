import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { AFRelationship, PDFHexString, PDFName, PDFString, type PDFDocument } from "pdf-lib";

/*
 * PDF/A-3b für E-Rechnungen (Phase H1, ZUGFeRD 2.3 / Factur-X): eingebettete Schrift (Liberation
 * Sans – gleiche Laufweiten wie Helvetica, SIL OFL), sRGB-Ausgabeprofil (Compact-ICC-Profiles,
 * CC0), XMP-Metadaten mit PDF/A- und Factur-X-Kennung, `factur-x.xml` als verknüpfte Datei.
 * Die Dateien liegen in `apps/admin/assets/pdf` und kommen per outputFileTracingIncludes ins
 * Image; im Betrieb wie lokal ist das Arbeitsverzeichnis `apps/admin`.
 */

const ASSETS = path.join(process.cwd(), "assets", "pdf");
const cache = new Map<string, Promise<Uint8Array>>();

function asset(name: string): Promise<Uint8Array> {
  let file = cache.get(name);
  if (!file) {
    file = readFile(path.join(ASSETS, name)).then((b) => new Uint8Array(b));
    cache.set(name, file);
  }
  return file;
}

/** Eingebettete Schriften statt der PDF-Standardschriften (PDF/A verlangt eingebettete) */
export async function embedPdfaFonts(doc: PDFDocument) {
  doc.registerFontkit(fontkit);
  const [regular, bold] = await Promise.all([
    asset("LiberationSans-Regular.ttf"),
    asset("LiberationSans-Bold.ttf"),
  ]);
  return {
    regular: await doc.embedFont(regular, { subset: true }),
    bold: await doc.embedFont(bold, { subset: true }),
  };
}

const xmlEscape = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Datum wie in der Info-Ansicht der PDF, nur im XMP-Format */
const xmpDate = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

interface PdfaMeta {
  title: string;
  author: string;
  creator: string;
  producer: string;
  date: Date;
  /** Factur-X: Name der eingebetteten Datei und Profil */
  facturX?: { fileName: string; conformance: "EN 16931" };
}

function xmp(meta: PdfaMeta): string {
  const fx = meta.facturX
    ? `
  <rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">
   <fx:DocumentType>INVOICE</fx:DocumentType>
   <fx:DocumentFileName>${xmlEscape(meta.facturX.fileName)}</fx:DocumentFileName>
   <fx:Version>1.0</fx:Version>
   <fx:ConformanceLevel>${meta.facturX.conformance}</fx:ConformanceLevel>
  </rdf:Description>
  <rdf:Description rdf:about=""
    xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/"
    xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#"
    xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
   <pdfaExtension:schemas>
    <rdf:Bag>
     <rdf:li rdf:parseType="Resource">
      <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
      <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>
      <pdfaSchema:prefix>fx</pdfaSchema:prefix>
      <pdfaSchema:property>
       <rdf:Seq>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentFileName</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>name of the embedded XML invoice file</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentType</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>INVOICE</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>Version</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The actual version of the Factur-X XML schema</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>ConformanceLevel</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The conformance level of the embedded Factur-X data</pdfaProperty:description></rdf:li>
       </rdf:Seq>
      </pdfaSchema:property>
     </rdf:li>
    </rdf:Bag>
   </pdfaExtension:schemas>
  </rdf:Description>`
    : "";
  const date = xmpDate(meta.date);
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
   <pdfaid:part>3</pdfaid:part>
   <pdfaid:conformance>B</pdfaid:conformance>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEscape(meta.title)}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>${xmlEscape(meta.author)}</rdf:li></rdf:Seq></dc:creator>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <xmp:CreatorTool>${xmlEscape(meta.creator)}</xmp:CreatorTool>
   <xmp:CreateDate>${date}</xmp:CreateDate>
   <xmp:ModifyDate>${date}</xmp:ModifyDate>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
   <pdf:Producer>${xmlEscape(meta.producer)}</pdf:Producer>
  </rdf:Description>${fx}
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

/**
 * Macht das Dokument zu PDF/A-3b: Info-Felder, XMP, Ausgabeprofil, Datei-ID und – für E-Rechnungen
 * – die angehängte XML. Vor `save({ useObjectStreams: false })` aufrufen; das Dokument muss mit
 * `updateMetadata: false` erzeugt sein, sonst überschreibt pdf-lib Producer und Datum.
 */
export async function finishPdfa(
  doc: PDFDocument,
  meta: PdfaMeta,
  attachment?: { xml: string },
): Promise<void> {
  doc.setTitle(meta.title);
  doc.setAuthor(meta.author);
  doc.setCreator(meta.creator);
  doc.setProducer(meta.producer);
  doc.setCreationDate(meta.date);
  doc.setModificationDate(meta.date);

  if (attachment && meta.facturX) {
    await doc.attach(new TextEncoder().encode(attachment.xml), meta.facturX.fileName, {
      mimeType: "text/xml",
      description: "Factur-X/ZUGFeRD-Rechnung (EN 16931)",
      creationDate: meta.date,
      modificationDate: meta.date,
      afRelationship: AFRelationship.Alternative,
    });
  }

  const metadata = doc.context.stream(new TextEncoder().encode(xmp(meta)), {
    Type: "Metadata",
    Subtype: "XML",
  });
  doc.catalog.set(PDFName.of("Metadata"), doc.context.register(metadata));

  const icc = doc.context.flateStream(await asset("sRGB-v2-micro.icc"), { N: 3 });
  const intent = doc.context.obj({
    Type: "OutputIntent",
    S: "GTS_PDFA1",
    OutputConditionIdentifier: PDFString.of("sRGB"),
    Info: PDFString.of("sRGB IEC61966-2.1"),
    DestOutputProfile: doc.context.register(icc),
  });
  doc.catalog.set(PDFName.of("OutputIntents"), doc.context.obj([doc.context.register(intent)]));

  // Datei-ID (Pflicht in PDF/A): stabil aus Titel und Datum – gleiche Rechnung, gleiche ID
  const id = createHash("md5").update(`${meta.title}|${meta.date.toISOString()}`).digest("hex");
  doc.context.trailerInfo.ID = doc.context.obj([
    PDFHexString.of(id),
    PDFHexString.of(id),
  ]);
}
