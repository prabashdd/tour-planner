CREATE TABLE "booking"."written_itinerary" (
	"reservation_id" integer PRIMARY KEY NOT NULL,
	"draft" jsonb,
	"draft_source" text,
	"draft_by" text,
	"draft_at" timestamp with time zone,
	"issued" jsonb,
	"issued_by" text,
	"issued_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "booking"."written_itinerary" ADD CONSTRAINT "written_itinerary_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;