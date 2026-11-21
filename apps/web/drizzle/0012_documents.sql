CREATE TABLE "booking"."document" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" integer NOT NULL,
	"kind" text NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"version" smallint NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"issued_by" text NOT NULL,
	"note" text,
	"pdf" "bytea" NOT NULL,
	CONSTRAINT "document_kind" CHECK ("booking"."document"."kind" in ('ITINERARY', 'RESERVATION_VOUCHER', 'SERVICE_VOUCHER'))
);
--> statement-breakpoint
ALTER TABLE "booking"."document" ADD CONSTRAINT "document_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_version_idx" ON "booking"."document" USING btree ("reservation_id","kind","subject","version");--> statement-breakpoint
CREATE INDEX "document_reservation_idx" ON "booking"."document" USING btree ("reservation_id");