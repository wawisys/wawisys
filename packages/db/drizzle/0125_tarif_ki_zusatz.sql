-- Zusatzpaket „+ KI“ (KI Automat): Läufe im Monat, im Betrag des Abos enthalten
ALTER TABLE "subscriptions" ADD COLUMN "ai_runs" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_ai_runs" CHECK ("subscriptions"."ai_runs" in (0, 4, 8, 12));