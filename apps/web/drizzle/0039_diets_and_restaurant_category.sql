ALTER TABLE "masterdata"."dietary_category" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."dietary_category" ADD COLUMN "standard" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."restaurant" ADD COLUMN "category" text;--> statement-breakpoint
-- ADR 0048: the dietary needs offered are Veg, Non-Veg, Jain Veg and Halal. The others stay in the data (hotels and old quotations point to them) but are switched off.
UPDATE "masterdata"."dietary_category" SET "name" = 'Veg' WHERE "name" = 'Vegetarian';--> statement-breakpoint
UPDATE "masterdata"."dietary_category" SET "name" = 'Jain Veg' WHERE "name" = 'Jain';--> statement-breakpoint
INSERT INTO "masterdata"."dietary_category" ("name", "standard") VALUES ('Non-Veg', true) ON CONFLICT ("name") DO UPDATE SET "standard" = true;--> statement-breakpoint
UPDATE "masterdata"."dietary_category" SET "active" = false WHERE "name" NOT IN ('Veg', 'Non-Veg', 'Jain Veg', 'Halal');
