CREATE TABLE "masterdata"."expressway_vehicle_category" (
	"id" serial PRIMARY KEY NOT NULL,
	"category" smallint NOT NULL,
	"name" text NOT NULL,
	"description" text,
	CONSTRAINT "expressway_vehicle_category_category_unique" UNIQUE("category")
);

--> statement-breakpoint
-- The expressway vehicle categories as listed by the product owner (2026-11-29).
INSERT INTO "masterdata"."expressway_vehicle_category" ("category", "name", "description") VALUES
	(1, 'Cars, Jeeps, Vans, Small buses', '2 axles and 4 wheels, dual purpose'),
	(2, 'Large buses, Lorries', '2 axles and 6 wheels'),
	(3, 'Heavy vehicles', '3 or more axles')
ON CONFLICT ("category") DO NOTHING;
