CREATE SCHEMA "citytour";
--> statement-breakpoint
CREATE TABLE "citytour"."city_tour" (
	"id" serial PRIMARY KEY NOT NULL,
	"destination_id" integer NOT NULL,
	"name" text NOT NULL,
	"duration_minutes" smallint DEFAULT 240 NOT NULL,
	"description" text,
	"agent_note" text,
	"season_months" smallint[],
	"active" boolean DEFAULT true NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "citytour"."city_tour_destination" (
	"tour_id" integer NOT NULL,
	"destination_id" integer NOT NULL,
	CONSTRAINT "city_tour_destination_tour_id_destination_id_pk" PRIMARY KEY("tour_id","destination_id")
);
--> statement-breakpoint
CREATE TABLE "citytour"."city_tour_stop" (
	"id" serial PRIMARY KEY NOT NULL,
	"tour_id" integer NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'DEFAULT' NOT NULL,
	"fee_foreign_cents" integer DEFAULT 0 NOT NULL,
	"fee_foreign_child_cents" integer,
	"fee_saarc_cents" integer,
	"fee_saarc_child_cents" integer,
	"fee_local_cents" integer,
	"fee_local_child_cents" integer,
	"group_fee_cents" integer,
	"group_size" smallint,
	"tax_included" boolean DEFAULT false NOT NULL,
	"charge_kind" text DEFAULT 'ENTRANCE' NOT NULL,
	"paid_on_site" boolean DEFAULT false NOT NULL,
	"pre_ticked" boolean DEFAULT false NOT NULL,
	"season_months" smallint[],
	"notes" text,
	CONSTRAINT "city_tour_stop_kind" CHECK ("citytour"."city_tour_stop"."kind" in ('DEFAULT', 'ON_REQUEST')),
	CONSTRAINT "city_tour_stop_charge_kind" CHECK ("citytour"."city_tour_stop"."charge_kind" in ('ENTRANCE', 'TUK_TUK', 'ACTIVITY'))
);
--> statement-breakpoint
ALTER TABLE "citytour"."city_tour_destination" ADD CONSTRAINT "city_tour_destination_tour_id_city_tour_id_fk" FOREIGN KEY ("tour_id") REFERENCES "citytour"."city_tour"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citytour"."city_tour_stop" ADD CONSTRAINT "city_tour_stop_tour_id_city_tour_id_fk" FOREIGN KEY ("tour_id") REFERENCES "citytour"."city_tour"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "city_tour_name_idx" ON "citytour"."city_tour" USING btree ("destination_id","name");--> statement-breakpoint
CREATE INDEX "city_tour_stop_tour_idx" ON "citytour"."city_tour_stop" USING btree ("tour_id","sort");--> statement-breakpoint
-- Move the city tours of ADR 0014 (masterdata) into this module (ADR 0015), keeping their ids so quotations still point at them.
INSERT INTO "citytour"."city_tour" ("id", "destination_id", "name", "duration_minutes", "description", "active", "sort", "source")
  SELECT "id", "destination_id", "name", "duration_minutes", "description", "active", "sort", "source" FROM "masterdata"."city_tour";
--> statement-breakpoint
INSERT INTO "citytour"."city_tour_stop" ("id", "tour_id", "sort", "name", "kind", "fee_foreign_cents", "fee_saarc_cents", "fee_local_cents", "tax_included", "notes")
  SELECT "id", "tour_id", "sort", "name", "kind", "fee_foreign_cents", "fee_saarc_cents", "fee_local_cents", "tax_included", "notes" FROM "masterdata"."city_tour_stop";
--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('"citytour"."city_tour"', 'id'), GREATEST((SELECT COALESCE(MAX("id"), 0) FROM "citytour"."city_tour"), 1), (SELECT COUNT(*) FROM "citytour"."city_tour") > 0);
--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('"citytour"."city_tour_stop"', 'id'), GREATEST((SELECT COALESCE(MAX("id"), 0) FROM "citytour"."city_tour_stop"), 1), (SELECT COUNT(*) FROM "citytour"."city_tour_stop") > 0);
