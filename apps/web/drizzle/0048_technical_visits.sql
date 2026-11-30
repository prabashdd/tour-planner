CREATE TABLE "masterdata"."technical_visit_category" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"description" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "technical_visit_category_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."technical_visit_place" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category_id" integer NOT NULL,
	"location" text NOT NULL,
	"route_kind" text NOT NULL,
	"from_destination_id" integer NOT NULL,
	"to_destination_id" integer,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "technical_visit_place_name_unique" UNIQUE("name"),
	CONSTRAINT "technical_visit_place_kind" CHECK ("masterdata"."technical_visit_place"."route_kind" in ('EN_ROUTE', 'IN_CITY')),
	CONSTRAINT "technical_visit_place_route" CHECK (("masterdata"."technical_visit_place"."route_kind" = 'EN_ROUTE' and "masterdata"."technical_visit_place"."to_destination_id" is not null and "masterdata"."technical_visit_place"."to_destination_id" <> "masterdata"."technical_visit_place"."from_destination_id") or ("masterdata"."technical_visit_place"."route_kind" = 'IN_CITY' and "masterdata"."technical_visit_place"."to_destination_id" is null))
);
--> statement-breakpoint
ALTER TABLE "masterdata"."technical_visit_place" ADD CONSTRAINT "technical_visit_place_category_id_technical_visit_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "masterdata"."technical_visit_category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."technical_visit_place" ADD CONSTRAINT "technical_visit_place_from_destination_id_destination_id_fk" FOREIGN KEY ("from_destination_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."technical_visit_place" ADD CONSTRAINT "technical_visit_place_to_destination_id_destination_id_fk" FOREIGN KEY ("to_destination_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "technical_visit_place_category_idx" ON "masterdata"."technical_visit_place" USING btree ("category_id");
--> statement-breakpoint
-- The categories of the product owner's file (2026-11-30). "GEM" (switched off) and "GEM S" (on) were one category: it is kept once, as Gem.
INSERT INTO "masterdata"."technical_visit_category" ("code", "description") VALUES
	('SPICE GARDEN', 'SPICE GARDEN'),
	('APPARELS', 'APPARELS'),
	('WOOD CARVING', 'WOOD CARVING'),
	('TEA', 'TEA'),
	('SILK', 'SILK'),
	('GEM', 'Gem'),
	('DUTY FREE', 'DUTY FREE')
ON CONFLICT ("code") DO NOTHING;

--> statement-breakpoint
-- The places of the product owner's list. Each is added only where its destinations exist, so a database without the destinations loaded yet gets none
-- (add them on Master data > Technical visits).
INSERT INTO "masterdata"."technical_visit_place" ("name", "category_id", "location", "route_kind", "from_destination_id", "to_destination_id")
SELECT v.name, c.id, v.location, v.kind, f.id, t.id
FROM (VALUES
	('Kingswood Tea Factory', 'TEA', 'Labukale', 'EN_ROUTE', 'Nuwara Eliya', 'Kandy'),
	('Damro Tea Factory', 'TEA', 'Labukale', 'EN_ROUTE', 'Nuwara Eliya', 'Kandy'),
	('Giragama Tea Factory', 'TEA', 'Pilimathalawe', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Oak-Ray Wood Carving', 'WOOD CARVING', 'Kandy', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Lak Arcade', 'WOOD CARVING', 'Colombo', 'IN_CITY', 'Colombo', NULL),
	('Susantha Spice', 'SPICE GARDEN', 'Mawanella', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Sirilak Spice', 'SPICE GARDEN', 'Mathale', 'EN_ROUTE', 'Dambulla', 'Kandy'),
	('777 Spice', 'SPICE GARDEN', 'Bentota', 'EN_ROUTE', 'Colombo', 'Bentota'),
	('Kandy Pure Gem', 'GEM', 'Kandy', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Upali Premadasa', 'GEM', 'Colombo', 'IN_CITY', 'Colombo', NULL),
	('Ida Gems', 'GEM', 'Bentota', 'EN_ROUTE', 'Colombo', 'Bentota'),
	('Oak-Ray Moonstone', 'GEM', 'Galle', 'IN_CITY', 'Galle', NULL)
) AS v(name, category, location, kind, from_name, to_name)
JOIN "masterdata"."technical_visit_category" c ON c.code = v.category
JOIN "masterdata"."destination" f ON f.name = v.from_name
LEFT JOIN "masterdata"."destination" t ON t.name = v.to_name
WHERE v.to_name IS NULL OR t.id IS NOT NULL
ON CONFLICT ("name") DO NOTHING;
