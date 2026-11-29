CREATE TABLE "masterdata"."arrival_charge" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"mandatory" boolean DEFAULT false NOT NULL,
	"price" numeric(12, 2),
	"sort" smallint DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "arrival_charge_name_unique" UNIQUE("name")
);
--> statement-breakpoint
-- ADR 0050: the charges of the arrival day, from the product owner. No price yet: Head Office sets them.
INSERT INTO "masterdata"."arrival_charge" ("name", "mandatory", "sort") VALUES
	('Airport Parking', true, 1),
	('Airport Entrance', true, 2),
	('Paging Board', true, 3),
	('Welcome Garland', false, 4),
	('Flower Bouquet', false, 5),
	('Dancing Group', false, 6);
