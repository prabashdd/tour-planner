CREATE TABLE "masterdata"."default_distance" (
	"id" serial PRIMARY KEY NOT NULL,
	"position" text NOT NULL,
	"from_name" text NOT NULL,
	"to_name" text NOT NULL,
	"km" numeric(7, 1) NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "default_distance_position" CHECK ("masterdata"."default_distance"."position" in ('START', 'END')),
	CONSTRAINT "default_distance_km" CHECK ("masterdata"."default_distance"."km" >= 0)
);
--> statement-breakpoint
-- ADR 0051: the four drives added to every tour with transport, from the product owner.
INSERT INTO "masterdata"."default_distance" ("position", "from_name", "to_name", "km", "sort") VALUES
	('START', 'Garage', 'Colombo', 10, 1),
	('START', 'Colombo', 'BIA', 35, 2),
	('END', 'BIA', 'Colombo', 35, 1),
	('END', 'Colombo', 'Garage', 10, 2);
