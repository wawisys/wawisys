/** Eine Zeile im Consent-Log – gespeichert wird sie in @wawisys/db (consent_log, mit RLS) */
export interface NewConsentLogRow {
  tenantId: string;
  consentId: string;
  version: number;
  method: string;
  categories: Record<string, boolean>;
  ipAnon: string;
  uaHash: string;
  path: string;
}

export interface ConsentLogRow extends NewConsentLogRow {
  createdAt: Date;
}
