CREATE TABLE "masterdata"."expressway" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"length_km" numeric(6, 2) NOT NULL,
	"northern_end" text NOT NULL,
	"southern_end" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "expressway_code_unique" UNIQUE("code")
);

--> statement-breakpoint
-- The expressways as listed by the product owner (2026-11-29). E05 is not in the list given, so it is not here.
INSERT INTO "masterdata"."expressway" ("code", "name", "length_km", "northern_end", "southern_end") VALUES
	('E01', 'Southern Expressway', 200.45, 'Kottawa (Colombo)', 'Mattala'),
	('E02', 'Outer Circular Expressway', 28.80, 'Kerawalapitiya', 'Kottawa (Colombo)'),
	('E03', 'Colombo-Katunayake Expressway', 25.80, 'Bandaranaike International Airport', 'New Kelani Bridge (Colombo)'),
	('E04', 'Central Expressway', 40.90, 'Kurunegala', 'Mirigama'),
	('E06', 'Magampura Expressway', 16.50, 'Andarawewa', 'Hambantota')
ON CONFLICT ("code") DO NOTHING;
