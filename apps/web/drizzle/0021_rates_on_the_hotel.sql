ALTER TABLE "masterdata"."property" ADD COLUMN "rate_currency" text DEFAULT 'USD' NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."property" ADD COLUMN "rate_tax_included" boolean;--> statement-breakpoint
ALTER TABLE "masterdata"."property" ADD COLUMN "rate_service_charge_included" boolean;--> statement-breakpoint
ALTER TABLE "masterdata"."property" ADD COLUMN "rate_terms" text;--> statement-breakpoint
ALTER TABLE "masterdata"."property" ADD COLUMN "rates_confirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_cancellation_rule" ADD COLUMN "property_id" integer;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_child_policy" ADD COLUMN "property_id" integer;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_period" ADD COLUMN "property_id" integer;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_period" ADD COLUMN "market" text;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_stay_rule" ADD COLUMN "property_id" integer;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_supplement" ADD COLUMN "property_id" integer;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_cancellation_rule" ADD CONSTRAINT "rate_cancellation_rule_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_child_policy" ADD CONSTRAINT "rate_child_policy_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_period" ADD CONSTRAINT "rate_period_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_stay_rule" ADD CONSTRAINT "rate_stay_rule_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_supplement" ADD CONSTRAINT "rate_supplement_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Move what each hotel's contract carried onto the hotel (ADR 0021). A hotel with several contracts keeps the general one's currency and tax flags.
UPDATE "masterdata"."property" p SET "rate_currency" = c."currency", "rate_tax_included" = c."tax_included", "rate_service_charge_included" = c."service_charge_included", "rate_terms" = c."terms"
FROM (SELECT DISTINCT ON ("property_id") * FROM "masterdata"."rate_contract" ORDER BY "property_id", ("market" IS NULL) DESC, ("status" = 'ACTIVE') DESC, "id") c
WHERE c."property_id" = p."id";--> statement-breakpoint
UPDATE "masterdata"."property" SET "rates_confirmed" = true WHERE EXISTS (SELECT 1 FROM "masterdata"."rate_contract" c WHERE c."property_id" = "masterdata"."property"."id" AND c."status" = 'ACTIVE');--> statement-breakpoint
UPDATE "masterdata"."rate_period" rp SET "property_id" = c."property_id", "market" = c."market" FROM "masterdata"."rate_contract" c WHERE c."id" = rp."contract_id";--> statement-breakpoint
-- Two contracts of one hotel may have used the same period label: keep the first, tell the others apart by their contract's name.
UPDATE "masterdata"."rate_period" rp SET "label" = rp."label" || ' (' || c."name" || ')' FROM "masterdata"."rate_contract" c
WHERE c."id" = rp."contract_id" AND rp."id" <> (SELECT min(o."id") FROM "masterdata"."rate_period" o WHERE o."property_id" = rp."property_id" AND o."label" = rp."label");--> statement-breakpoint
UPDATE "masterdata"."rate_supplement" x SET "property_id" = c."property_id" FROM "masterdata"."rate_contract" c WHERE c."id" = x."contract_id";--> statement-breakpoint
UPDATE "masterdata"."rate_child_policy" x SET "property_id" = c."property_id" FROM "masterdata"."rate_contract" c WHERE c."id" = x."contract_id";--> statement-breakpoint
UPDATE "masterdata"."rate_cancellation_rule" x SET "property_id" = c."property_id" FROM "masterdata"."rate_contract" c WHERE c."id" = x."contract_id";--> statement-breakpoint
UPDATE "masterdata"."rate_stay_rule" x SET "property_id" = c."property_id" FROM "masterdata"."rate_contract" c WHERE c."id" = x."contract_id";
