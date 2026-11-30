ALTER TABLE "masterdata"."technical_visit_place" ADD COLUMN "address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."technical_visit_place" ADD COLUMN "phone" text DEFAULT '' NOT NULL;

--> statement-breakpoint
-- The venues of the office's shopping list (Shopping_List_Red_App.docx, 2026-11-30), with their addresses and telephone numbers.
-- The venues already on the list are updated by name; the new ones are added where their destinations exist.
UPDATE "masterdata"."technical_visit_place" AS p SET "name" = v.new_name, "location" = v.location, "address" = v.address, "phone" = v.phone
FROM (VALUES
	('Susantha Spice', 'Susantha Spice and Herbal Garden', 'Mawanella', 'No 27, Ganethenne, Hingula-Weththewa Rd, Mawanella', '077 912 3911'),
	('777 Spice', 'Kosgoda Spice Garden 777', 'Kosgoda', '607 Hegalla, Kosgoda', '072-2048143'),
	('Upali Premadasa', 'Upali Premadasa Gems & Jewellery', 'Colombo', 'Colombo', '0777-374569'),
	('Ida Gems', 'Aida Gems & Jewellery', 'Bentota', '192, Galle Road, Bentota', '034 2275 397'),
	('Kandy Pure Gem', 'Pure Gems', 'Kandy', '398 Peradeniya Road, Kandy', '077-4416645'),
	('Oak-Ray Wood Carving', 'Oak-Ray Wood Carving', 'Kandy', 'Deveni Rajasinghe Mw, Kandy', '077 307 9291 / 081 238 6161'),
	('Damro Tea Factory', 'Damro Labookelle Tea Factory', 'Labukale', 'Nuwara Eliya', '077 298 0161'),
	('Giragama Tea Factory', 'Giragama Tea Factory', 'Pilimathalawa', 'Giragama Estate Rd, Pilimathalawa', '081 2577 578')
) AS v(old_name, new_name, location, address, phone)
WHERE p."name" = v.old_name;

--> statement-breakpoint
INSERT INTO "masterdata"."technical_visit_place" ("name", "category_id", "location", "address", "phone", "route_kind", "from_destination_id", "to_destination_id")
SELECT v.name, c.id, v.location, v.address, v.phone, v.kind, f.id, t.id
FROM (VALUES
	('Regent Spice', 'SPICE GARDEN', 'Matale', '', '0777-426390', 'EN_ROUTE', 'Dambulla', 'Kandy'),
	('Hemachandras (Kandy) Limited', 'GEM', 'Kandy', '# 939, Peradeniya Road, Kandy', '077-2003785', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Serene Gem Gallery', 'GEM', 'Kandy', '# 947/A, Peradeniya Road, Kandy', '071-1012761', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Laksala', 'WOOD CARVING', 'Colombo', '215 Bauddhaloka Mw, Colombo', '0112 580 579', 'IN_CITY', 'Colombo', NULL),
	('Nishantha Wood Carving', 'WOOD CARVING', 'Kandy', '202 Peradeniya Road, Kandy', '081 7390 390', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Lak Medura', 'WOOD CARVING', 'Colombo', 'Anagarika Dharmapala Mawatha, Colombo 7', '076-7690209', 'IN_CITY', 'Colombo', NULL),
	('Laksaru Wood Carving', 'WOOD CARVING', 'Colombo', 'No 261 R A De Mel Mawatha, Colombo 3', '0112574858', 'IN_CITY', 'Colombo', NULL),
	('Pilimathalawa Tea Factory', 'TEA', 'Pilimathalawa', '441 Colombo Road, Pilimathalawa', '077 309 6076', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Tea Gate', 'TEA', 'Colombo', 'No 40, 1/3 Glen Aber Place, Colombo 3', '0777201961', 'IN_CITY', 'Colombo', NULL),
	('Bluefield Tea Garden', 'TEA', 'Ramboda', 'Nuwara Eliya Road, Ramboda', '0777-847847', 'EN_ROUTE', 'Nuwara Eliya', 'Kandy'),
	('Aloy Silk', 'SILK', 'Kandy', 'No 806, Peradeniya Road, Kandy', '0777201961', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('Oak-Ray Silk', 'SILK', 'Kandy', 'Deveni Rajasinghe Mw, Kandy', '077 307 9291 / 081 238 6161', 'EN_ROUTE', 'Colombo', 'Kandy'),
	('ODEL PLC', 'APPARELS', 'Colombo', 'Ward Place, Colombo 7', '', 'IN_CITY', 'Colombo', NULL)
) AS v(name, category, location, address, phone, kind, from_name, to_name)
JOIN "masterdata"."technical_visit_category" c ON c.code = v.category
JOIN "masterdata"."destination" f ON f.name = v.from_name
LEFT JOIN "masterdata"."destination" t ON t.name = v.to_name
WHERE v.to_name IS NULL OR t.id IS NOT NULL
ON CONFLICT ("name") DO NOTHING;
