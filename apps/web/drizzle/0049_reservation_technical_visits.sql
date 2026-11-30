CREATE TABLE "booking"."reservation_technical_visit" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" integer NOT NULL,
	"date" date NOT NULL,
	"place_id" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking"."reservation" ADD COLUMN "technical_visits_saved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "booking"."reservation_technical_visit" ADD CONSTRAINT "reservation_technical_visit_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reservation_technical_visit_idx" ON "booking"."reservation_technical_visit" USING btree ("reservation_id","date","place_id");