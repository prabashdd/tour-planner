CREATE TABLE "masterdata"."guide_cost" (
	"id" serial PRIMARY KEY NOT NULL,
	"guide_type" text NOT NULL,
	"person" text NOT NULL,
	"kind" text NOT NULL,
	"only_if_hotel_lacks" boolean DEFAULT false NOT NULL,
	"amount_lkr" numeric(12, 2) NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "guide_cost_type" CHECK ("masterdata"."guide_cost"."guide_type" in ('DRIVER', 'CHAUFFEUR', 'NATIONAL')),
	CONSTRAINT "guide_cost_person" CHECK ("masterdata"."guide_cost"."person" in ('DRIVER', 'CHAUFFEUR', 'NATIONAL')),
	CONSTRAINT "guide_cost_kind" CHECK ("masterdata"."guide_cost"."kind" in ('FEE', 'ACCOMMODATION')),
	CONSTRAINT "guide_cost_amount" CHECK ("masterdata"."guide_cost"."amount_lkr" >= 0)
);
--> statement-breakpoint
ALTER TABLE "masterdata"."property" ADD COLUMN "guide_accommodation" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- ADR 0052: the guide cost scheme, from the product owner (Sri Lankan rupees; a fee for each tour day, accommodation for each night).
INSERT INTO "masterdata"."guide_cost" ("guide_type", "person", "kind", "only_if_hotel_lacks", "amount_lkr", "sort") VALUES
	('DRIVER', 'DRIVER', 'FEE', false, 2000, 1),
	('DRIVER', 'DRIVER', 'ACCOMMODATION', true, 2000, 2),
	('CHAUFFEUR', 'CHAUFFEUR', 'FEE', false, 2500, 1),
	('CHAUFFEUR', 'CHAUFFEUR', 'ACCOMMODATION', true, 2000, 2),
	('NATIONAL', 'NATIONAL', 'FEE', false, 7000, 1),
	('NATIONAL', 'NATIONAL', 'ACCOMMODATION', false, 5000, 2),
	('NATIONAL', 'DRIVER', 'ACCOMMODATION', true, 2000, 3);
