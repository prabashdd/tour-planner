ALTER TABLE "masterdata"."vehicle_type" ADD COLUMN "expressway_category" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."vehicle_type" ADD CONSTRAINT "vehicle_type_expressway_category" CHECK ("masterdata"."vehicle_type"."expressway_category" in (1, 2, 3));
--> statement-breakpoint
-- A starting point, for Head Office to correct on Vehicles and drivers: cars and vans pay Category 1; Mini Coach and every larger coach or bus (14 seats and more) pay Category 2.
UPDATE "masterdata"."vehicle_type" SET "expressway_category" = 2 WHERE "max_capacity" >= 14;
