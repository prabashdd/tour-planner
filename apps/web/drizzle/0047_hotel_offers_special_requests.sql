ALTER TABLE "masterdata"."property" ADD COLUMN "offers_special_requests" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- A hotel that already has special request prices is one that offers them, so its prices stay reachable on its page (ADR 0061).
UPDATE "masterdata"."property" SET "offers_special_requests" = true WHERE "id" IN (SELECT "property_id" FROM "masterdata"."special_rate" WHERE "property_id" IS NOT NULL);
