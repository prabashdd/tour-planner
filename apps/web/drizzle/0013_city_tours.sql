CREATE TABLE "masterdata"."city_tour" (
	"id" serial PRIMARY KEY NOT NULL,
	"destination_id" integer NOT NULL,
	"name" text NOT NULL,
	"duration_minutes" smallint DEFAULT 240 NOT NULL,
	"description" text,
	"active" boolean DEFAULT true NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "masterdata"."city_tour_stop" (
	"id" serial PRIMARY KEY NOT NULL,
	"tour_id" integer NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'DEFAULT' NOT NULL,
	"fee_foreign_cents" integer DEFAULT 0 NOT NULL,
	"fee_saarc_cents" integer,
	"fee_local_cents" integer,
	"tax_included" boolean DEFAULT false NOT NULL,
	"notes" text,
	CONSTRAINT "city_tour_stop_kind" CHECK ("masterdata"."city_tour_stop"."kind" in ('DEFAULT', 'ON_REQUEST'))
);
--> statement-breakpoint
ALTER TABLE "masterdata"."destination" ADD COLUMN "city_tour_available" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."city_tour" ADD CONSTRAINT "city_tour_destination_id_destination_id_fk" FOREIGN KEY ("destination_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."city_tour_stop" ADD CONSTRAINT "city_tour_stop_tour_id_city_tour_id_fk" FOREIGN KEY ("tour_id") REFERENCES "masterdata"."city_tour"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "city_tour_name_idx" ON "masterdata"."city_tour" USING btree ("destination_id","name");--> statement-breakpoint
CREATE INDEX "city_tour_stop_tour_idx" ON "masterdata"."city_tour_stop" USING btree ("tour_id","sort");