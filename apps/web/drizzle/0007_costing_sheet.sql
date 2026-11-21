ALTER TABLE "quotation"."quotation" ADD COLUMN "pricing_basis" text DEFAULT 'PLAN' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotation"."quotation" ADD COLUMN "costing" jsonb;--> statement-breakpoint
ALTER TABLE "quotation"."quotation" ADD CONSTRAINT "quotation_pricing_basis" CHECK ("quotation"."quotation"."pricing_basis" in ('PLAN', 'SHEET'));
