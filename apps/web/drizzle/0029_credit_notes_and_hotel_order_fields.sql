CREATE TABLE "booking"."credit_note" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" integer NOT NULL,
	"number" text NOT NULL,
	"invoice_number" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"reason" text NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"issued_by" text NOT NULL,
	"pdf" "bytea" NOT NULL,
	CONSTRAINT "credit_note_number_unique" UNIQUE("number"),
	CONSTRAINT "credit_note_amount" CHECK ("booking"."credit_note"."amount_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "booking"."hotel_confirmation" ADD COLUMN "agreed_rate" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "booking"."hotel_confirmation" ADD COLUMN "rate_approved_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "booking"."hotel_confirmation" ADD COLUMN "remarks" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "booking"."credit_note" ADD CONSTRAINT "credit_note_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credit_note_reservation_idx" ON "booking"."credit_note" USING btree ("reservation_id");