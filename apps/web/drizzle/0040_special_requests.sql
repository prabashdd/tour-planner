CREATE TABLE "masterdata"."special_item" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"events" text[] DEFAULT '{}'::text[] NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "special_item_kind" CHECK ("masterdata"."special_item"."kind" in ('INCLUDE', 'ADDON'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."special_rate" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_code" text NOT NULL,
	"item_id" integer,
	"property_id" integer,
	"restaurant_id" integer,
	"per" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "special_rate_event" CHECK ("masterdata"."special_rate"."event_code" in ('FULL_DAY_CONFERENCE', 'HALF_DAY_CONFERENCE', 'GALA_DINNER')),
	CONSTRAINT "special_rate_per" CHECK ("masterdata"."special_rate"."per" in ('PERSON', 'EVENT')),
	CONSTRAINT "special_rate_one_venue" CHECK (("masterdata"."special_rate"."property_id" is null) <> ("masterdata"."special_rate"."restaurant_id" is null)),
	CONSTRAINT "special_rate_amount" CHECK ("masterdata"."special_rate"."amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "masterdata"."special_rate" ADD CONSTRAINT "special_rate_item_id_special_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "masterdata"."special_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."special_rate" ADD CONSTRAINT "special_rate_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."special_rate" ADD CONSTRAINT "special_rate_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "masterdata"."restaurant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "special_rate_unique_idx" ON "masterdata"."special_rate" USING btree ("event_code",coalesce("item_id", 0),coalesce("property_id", 0),coalesce("restaurant_id", 0));--> statement-breakpoint
-- ADR 0049: the starting lists, from the product owner. Head Office can rename them, add to them and switch them off.
INSERT INTO "masterdata"."special_item" ("name", "kind", "events", "sort") VALUES
	('Two times Tea-break', 'INCLUDE', '{FULL_DAY_CONFERENCE}', 1),
	('One time Tea-break', 'INCLUDE', '{HALF_DAY_CONFERENCE}', 1),
	('Lunch', 'INCLUDE', '{FULL_DAY_CONFERENCE,HALF_DAY_CONFERENCE}', 2),
	('2+2 Pass Around', 'INCLUDE', '{GALA_DINNER}', 1),
	('Soft Drinks, Water & Fresh Juices', 'INCLUDE', '{GALA_DINNER}', 2),
	('LED Panel', 'ADDON', '{FULL_DAY_CONFERENCE,HALF_DAY_CONFERENCE}', 1),
	('Sound system', 'ADDON', '{FULL_DAY_CONFERENCE,HALF_DAY_CONFERENCE}', 2),
	('Projector', 'ADDON', '{FULL_DAY_CONFERENCE,HALF_DAY_CONFERENCE}', 3),
	('Hard Liquor', 'ADDON', '{GALA_DINNER}', 1),
	('Dancing Group', 'ADDON', '{GALA_DINNER}', 2),
	('Dancing Girls', 'ADDON', '{GALA_DINNER}', 3),
	('DJ', 'ADDON', '{GALA_DINNER}', 4),
	('Compere', 'ADDON', '{GALA_DINNER}', 5),
	('Chief Guest', 'ADDON', '{GALA_DINNER}', 6);
