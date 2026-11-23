CREATE TABLE "booking"."hotel_confirmation" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" integer NOT NULL,
	"position" smallint NOT NULL,
	"hotel_contact" text NOT NULL,
	"reference" text DEFAULT '' NOT NULL,
	"manager_id" text NOT NULL,
	"manager_name" text NOT NULL,
	"confirmed_on" date NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking"."hotel_confirmation" ADD CONSTRAINT "hotel_confirmation_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "hotel_confirmation_stay_idx" ON "booking"."hotel_confirmation" USING btree ("reservation_id","position");