-- Ultra All Inclusive joins the meal plans (rates sheet and quotations); the single-meal plans move down one place.
UPDATE "masterdata"."meal_plan" SET "sort" = "sort" + 1 WHERE "code" IN ('BO', 'LC', 'DO') AND "sort" < 99;--> statement-breakpoint
INSERT INTO "masterdata"."meal_plan" ("code", "name", "sort") VALUES ('UAI', 'Ultra All Inclusive', 5) ON CONFLICT ("code") DO NOTHING;
