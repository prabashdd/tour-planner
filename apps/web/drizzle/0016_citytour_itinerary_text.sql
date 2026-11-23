ALTER TABLE "citytour"."city_tour" ADD COLUMN "intro_text" text;--> statement-breakpoint
ALTER TABLE "citytour"."city_tour" ADD COLUMN "closing_text" text;--> statement-breakpoint
ALTER TABLE "citytour"."city_tour_stop" ADD COLUMN "itinerary_text" text;--> statement-breakpoint
ALTER TABLE "citytour"."city_tour_stop" ADD COLUMN "visit_minutes" smallint;