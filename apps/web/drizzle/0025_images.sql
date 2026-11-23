CREATE TABLE "masterdata"."image" (
	"id" serial PRIMARY KEY NOT NULL,
	"subject" text NOT NULL,
	"subject_id" integer NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"file_key" text NOT NULL,
	"thumb_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "image_subject" CHECK ("masterdata"."image"."subject" in ('destination', 'attraction', 'vehicle_type', 'vehicle'))
);
--> statement-breakpoint
CREATE INDEX "image_subject_idx" ON "masterdata"."image" USING btree ("subject","subject_id");