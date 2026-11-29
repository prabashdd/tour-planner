ALTER TABLE "citytour"."city_tour" ADD COLUMN "distance_km" numeric(6, 1);--> statement-breakpoint
-- ADR 0053: the distance driven for each city tour, from the product owner.
UPDATE "citytour"."city_tour" AS t SET "distance_km" = v.km FROM (VALUES
	('Anuradhapura City Tour', 40.0),
	('Arugam Bay City Tour', 40.0),
	('Bentota City Tour', 50.0),
	('Colombo City Tour', 40.0),
	('Dambulla & Sigiriya City Tour', 50.0),
	('Ella City Tour', 30.0),
	('Galle City Tour', 30.0),
	('Hiriketiya City Tour', 20.0),
	('Jaffna City Tour', 100.0),
	('Kalutara City Tour', 110.0),
	('Kandy City Tour', 40.0),
	('Mirissa City Tour', 40.0),
	('Nuwara Eliya City Tour', 40.0),
	('Polonnaruwa City Tour', 40.0),
	('Trincomalee City Tour', 40.0),
	('Yala & Kataragama City Tour', 40.0)
) AS v("name", "km") WHERE t."name" = v."name";--> statement-breakpoint
-- The Pinnawala and Ramboda tours are excursions, not city tours: switched off (kept, with their stops, for the excursions to come).
UPDATE "citytour"."city_tour" SET "active" = false WHERE "name" IN ('Pinnawala Excursion', 'Ramboda Excursion');
