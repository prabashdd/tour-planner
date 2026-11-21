CREATE SCHEMA "masterdata";
--> statement-breakpoint
CREATE TABLE "masterdata"."attraction" (
	"id" serial PRIMARY KEY NOT NULL,
	"destination_id" integer NOT NULL,
	"name" text NOT NULL,
	"pricing_method" text DEFAULT 'PER_PERSON' NOT NULL,
	"is_safari" boolean DEFAULT false NOT NULL,
	"jeep_capacity" smallint,
	"fixed_group_size" smallint,
	"tuk_tuk" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"legacy_id" integer,
	CONSTRAINT "attraction_legacy_id_unique" UNIQUE("legacy_id"),
	CONSTRAINT "attraction_pricing_method" CHECK ("masterdata"."attraction"."pricing_method" in ('PER_PERSON', 'FIXED_GROUP'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."destination" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"region" text,
	"country" text DEFAULT 'Sri Lanka' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"legacy_id" integer,
	CONSTRAINT "destination_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."dietary_category" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "dietary_category_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."driver" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"short_name" text,
	"phone" text,
	"license_no" text,
	"role" text DEFAULT 'DRIVER' NOT NULL,
	"is_chauffeur_guide" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"legacy_id" integer,
	CONSTRAINT "driver_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."guide" (
	"id" serial PRIMARY KEY NOT NULL,
	"guide_no" text NOT NULL,
	"name" text NOT NULL,
	"guide_type" text DEFAULT 'NATIONAL_GUIDE' NOT NULL,
	"phone" text,
	"email" text,
	"town" text,
	"active" boolean DEFAULT true NOT NULL,
	"legacy_id" integer,
	CONSTRAINT "guide_guide_no_unique" UNIQUE("guide_no"),
	CONSTRAINT "guide_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."guide_language" (
	"guide_id" integer NOT NULL,
	"language_id" integer NOT NULL,
	CONSTRAINT "guide_language_guide_id_language_id_pk" PRIMARY KEY("guide_id","language_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."hotel_inclusion" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	CONSTRAINT "hotel_inclusion_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."info_article" (
	"id" serial PRIMARY KEY NOT NULL,
	"category" text DEFAULT 'GENERAL' NOT NULL,
	"destination_id" integer,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"legacy_id" integer,
	CONSTRAINT "info_article_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."language" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "language_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."location_distance" (
	"id" serial PRIMARY KEY NOT NULL,
	"from_id" integer NOT NULL,
	"to_id" integer NOT NULL,
	"route_type" text NOT NULL,
	"distance_km" numeric(8, 1) NOT NULL,
	"duration_minutes" integer,
	"suspect" boolean DEFAULT false NOT NULL,
	CONSTRAINT "location_distance_route" CHECK ("masterdata"."location_distance"."route_type" in ('ROAD', 'OSM'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."meal_plan" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "masterdata"."misc_cost_type" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"by_nationality" boolean DEFAULT false NOT NULL,
	CONSTRAINT "misc_cost_type_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."nationality" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"fee_class" text DEFAULT 'FOREIGN' NOT NULL,
	"market" text,
	"active" boolean DEFAULT true NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	CONSTRAINT "nationality_fee_class" CHECK ("masterdata"."nationality"."fee_class" in ('LOCAL', 'SAARC', 'FOREIGN'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."promotion" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL,
	"min_group_size" smallint,
	"destination_id" integer,
	"season_id" integer,
	"active" boolean DEFAULT true NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	CONSTRAINT "promotion_type" CHECK ("masterdata"."promotion"."type" in ('PERCENTAGE', 'FIXED_AMOUNT'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."property" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"legal_name" text,
	"type_id" integer,
	"destination_id" integer NOT NULL,
	"address" text,
	"star_rating" smallint,
	"phone" text,
	"email" text,
	"website" text,
	"children_allowed" boolean,
	"baby_cot" text,
	"extra_beds" text,
	"check_in_time" text,
	"check_out_time" text,
	"vat_registered" boolean,
	"payment_terms" text,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"rated" boolean DEFAULT false NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"legacy_id" integer,
	"legacy_v2_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_legacy_v2_id_unique" UNIQUE("legacy_v2_id"),
	CONSTRAINT "property_source_check" CHECK ("masterdata"."property"."source" in ('LEGACY', 'SHEET', 'MANUAL', 'DEMO'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."property_child_rule" (
	"id" serial PRIMARY KEY NOT NULL,
	"property_id" integer NOT NULL,
	"age_from" numeric(4, 1) NOT NULL,
	"age_to" numeric(4, 1) NOT NULL,
	"bed_arrangement" text NOT NULL,
	"stay_policy" text NOT NULL,
	"meal_policy" text,
	"breakfast_policy" text,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "masterdata"."property_dietary" (
	"property_id" integer NOT NULL,
	"dietary_id" integer NOT NULL,
	"on_request" boolean DEFAULT false NOT NULL,
	CONSTRAINT "property_dietary_property_id_dietary_id_pk" PRIMARY KEY("property_id","dietary_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."property_inclusion" (
	"property_id" integer NOT NULL,
	"inclusion_id" integer NOT NULL,
	"cost" numeric(12, 2),
	CONSTRAINT "property_inclusion_property_id_inclusion_id_pk" PRIMARY KEY("property_id","inclusion_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."property_room" (
	"id" serial PRIMARY KEY NOT NULL,
	"property_id" integer NOT NULL,
	"name" text NOT NULL,
	"category_id" integer,
	"pricing_unit" text DEFAULT 'ROOM' NOT NULL,
	"unit_count" smallint,
	"bedrooms" smallint,
	"max_total" smallint,
	"max_adults" smallint,
	"max_children" smallint,
	"max_extra_beds" smallint,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"legacy_v2_id" integer,
	CONSTRAINT "property_room_legacy_v2_id_unique" UNIQUE("legacy_v2_id"),
	CONSTRAINT "property_room_pricing_unit" CHECK ("masterdata"."property_room"."pricing_unit" in ('ROOM', 'UNIT'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."property_type" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "property_type_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."rate" (
	"id" serial PRIMARY KEY NOT NULL,
	"family" text NOT NULL,
	"subject_id" integer,
	"season_id" integer,
	"fee_class" text,
	"kind" text,
	"amount" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	CONSTRAINT "rate_currency" CHECK ("masterdata"."rate"."currency" in ('USD', 'LKR', 'PERCENT')),
	CONSTRAINT "rate_amount" CHECK ("masterdata"."rate"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "masterdata"."rate_cancellation_rule" (
	"id" serial PRIMARY KEY NOT NULL,
	"contract_id" integer NOT NULL,
	"period_label" text,
	"within_days" smallint NOT NULL,
	"penalty_percent" numeric(5, 2) NOT NULL,
	"penalty_basis" text NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "masterdata"."rate_child_policy" (
	"id" serial PRIMARY KEY NOT NULL,
	"contract_id" integer NOT NULL,
	"applies_to" text NOT NULL,
	"age_from" numeric(4, 1) NOT NULL,
	"age_to" numeric(4, 1) NOT NULL,
	"bed_arrangement" text,
	"meal_plan" text,
	"charge" text NOT NULL,
	"percent" numeric(5, 2),
	"amount" numeric(12, 2),
	"note" text,
	CONSTRAINT "rate_child_policy_charge" CHECK ("masterdata"."rate_child_policy"."charge" in ('FREE', 'PERCENT', 'FIXED'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."rate_contract" (
	"id" serial PRIMARY KEY NOT NULL,
	"property_id" integer NOT NULL,
	"external_key" text NOT NULL,
	"name" text NOT NULL,
	"market" text,
	"valid_from" date,
	"valid_to" date,
	"booking_from" date,
	"booking_to" date,
	"currency" text DEFAULT 'USD' NOT NULL,
	"tax_included" boolean,
	"service_charge_included" boolean,
	"terms" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"missing_since" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rate_contract_status" CHECK ("masterdata"."rate_contract"."status" in ('DRAFT', 'ACTIVE', 'ENDED')),
	CONSTRAINT "rate_contract_currency" CHECK ("masterdata"."rate_contract"."currency" in ('USD', 'LKR'))
);
--> statement-breakpoint
CREATE TABLE "masterdata"."rate_period" (
	"id" serial PRIMARY KEY NOT NULL,
	"contract_id" integer NOT NULL,
	"label" text NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "masterdata"."rate_stay_rule" (
	"id" serial PRIMARY KEY NOT NULL,
	"contract_id" integer NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL,
	"min_nights" smallint NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "masterdata"."rate_supplement" (
	"id" serial PRIMARY KEY NOT NULL,
	"contract_id" integer NOT NULL,
	"kind" text NOT NULL,
	"label" text,
	"amount" numeric(12, 2) NOT NULL,
	"unit" text NOT NULL,
	"compulsory" boolean DEFAULT false NOT NULL,
	"applies_on" date,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "masterdata"."rate_sync_run" (
	"id" serial PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"trigger" text NOT NULL,
	"actor" text NOT NULL,
	"status" text NOT NULL,
	"counts" jsonb,
	"diff" jsonb,
	"message" text
);
--> statement-breakpoint
CREATE TABLE "masterdata"."restaurant" (
	"id" serial PRIMARY KEY NOT NULL,
	"destination_id" integer NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "masterdata"."restaurant_closed_day" (
	"restaurant_id" integer NOT NULL,
	"day_of_week" smallint NOT NULL,
	CONSTRAINT "restaurant_closed_day_restaurant_id_day_of_week_pk" PRIMARY KEY("restaurant_id","day_of_week")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."restaurant_dietary" (
	"restaurant_id" integer NOT NULL,
	"dietary_id" integer NOT NULL,
	CONSTRAINT "restaurant_dietary_restaurant_id_dietary_id_pk" PRIMARY KEY("restaurant_id","dietary_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."room_category" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "room_category_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."room_rate" (
	"id" serial PRIMARY KEY NOT NULL,
	"period_id" integer NOT NULL,
	"room_id" integer NOT NULL,
	"meal_plan" text,
	"occupancy" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"note" text,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"superseded_at" timestamp with time zone,
	"missing_since" timestamp with time zone,
	CONSTRAINT "room_rate_occupancy" CHECK ("masterdata"."room_rate"."occupancy" in ('SGL', 'DBL', 'TPL', 'UNIT')),
	CONSTRAINT "room_rate_amount" CHECK ("masterdata"."room_rate"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "masterdata"."season" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"start_md" text,
	"end_md" text,
	"legacy_id" integer,
	CONSTRAINT "season_code_unique" UNIQUE("code"),
	CONSTRAINT "season_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."site_tour_package" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	CONSTRAINT "site_tour_package_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."site_tour_package_site" (
	"package_id" integer NOT NULL,
	"attraction_id" integer NOT NULL,
	CONSTRAINT "site_tour_package_site_package_id_attraction_id_pk" PRIMARY KEY("package_id","attraction_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."vehicle" (
	"id" serial PRIMARY KEY NOT NULL,
	"registration_no" text NOT NULL,
	"type_id" integer NOT NULL,
	"seating_capacity" smallint NOT NULL,
	"method" text DEFAULT 'CONTRACTED' NOT NULL,
	"owner_name" text,
	"insurance_company" text,
	"policy_number" text,
	"insurance_expiry" date,
	"revenue_license_expiry" date,
	"driver_id" integer,
	"active" boolean DEFAULT true NOT NULL,
	"legacy_id" integer,
	CONSTRAINT "vehicle_registration_no_unique" UNIQUE("registration_no"),
	CONSTRAINT "vehicle_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "masterdata"."vehicle_type" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"min_capacity" smallint NOT NULL,
	"max_capacity" smallint NOT NULL,
	"guide_rule" text DEFAULT 'OPTIONAL' NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"legacy_id" integer,
	CONSTRAINT "vehicle_type_name_unique" UNIQUE("name"),
	CONSTRAINT "vehicle_type_legacy_id_unique" UNIQUE("legacy_id"),
	CONSTRAINT "vehicle_type_guide_rule" CHECK ("masterdata"."vehicle_type"."guide_rule" in ('OPTIONAL', 'NATIONAL_COMPULSORY'))
);
--> statement-breakpoint
ALTER TABLE "masterdata"."attraction" ADD CONSTRAINT "attraction_destination_id_destination_id_fk" FOREIGN KEY ("destination_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."guide_language" ADD CONSTRAINT "guide_language_guide_id_guide_id_fk" FOREIGN KEY ("guide_id") REFERENCES "masterdata"."guide"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."guide_language" ADD CONSTRAINT "guide_language_language_id_language_id_fk" FOREIGN KEY ("language_id") REFERENCES "masterdata"."language"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."info_article" ADD CONSTRAINT "info_article_destination_id_destination_id_fk" FOREIGN KEY ("destination_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."location_distance" ADD CONSTRAINT "location_distance_from_id_destination_id_fk" FOREIGN KEY ("from_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."location_distance" ADD CONSTRAINT "location_distance_to_id_destination_id_fk" FOREIGN KEY ("to_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."promotion" ADD CONSTRAINT "promotion_destination_id_destination_id_fk" FOREIGN KEY ("destination_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."promotion" ADD CONSTRAINT "promotion_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "masterdata"."season"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property" ADD CONSTRAINT "property_type_id_property_type_id_fk" FOREIGN KEY ("type_id") REFERENCES "masterdata"."property_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property" ADD CONSTRAINT "property_destination_id_destination_id_fk" FOREIGN KEY ("destination_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property_child_rule" ADD CONSTRAINT "property_child_rule_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property_dietary" ADD CONSTRAINT "property_dietary_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property_dietary" ADD CONSTRAINT "property_dietary_dietary_id_dietary_category_id_fk" FOREIGN KEY ("dietary_id") REFERENCES "masterdata"."dietary_category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property_inclusion" ADD CONSTRAINT "property_inclusion_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property_inclusion" ADD CONSTRAINT "property_inclusion_inclusion_id_hotel_inclusion_id_fk" FOREIGN KEY ("inclusion_id") REFERENCES "masterdata"."hotel_inclusion"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property_room" ADD CONSTRAINT "property_room_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."property_room" ADD CONSTRAINT "property_room_category_id_room_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "masterdata"."room_category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate" ADD CONSTRAINT "rate_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "masterdata"."season"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_cancellation_rule" ADD CONSTRAINT "rate_cancellation_rule_contract_id_rate_contract_id_fk" FOREIGN KEY ("contract_id") REFERENCES "masterdata"."rate_contract"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_child_policy" ADD CONSTRAINT "rate_child_policy_contract_id_rate_contract_id_fk" FOREIGN KEY ("contract_id") REFERENCES "masterdata"."rate_contract"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_contract" ADD CONSTRAINT "rate_contract_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "masterdata"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_period" ADD CONSTRAINT "rate_period_contract_id_rate_contract_id_fk" FOREIGN KEY ("contract_id") REFERENCES "masterdata"."rate_contract"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_stay_rule" ADD CONSTRAINT "rate_stay_rule_contract_id_rate_contract_id_fk" FOREIGN KEY ("contract_id") REFERENCES "masterdata"."rate_contract"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_supplement" ADD CONSTRAINT "rate_supplement_contract_id_rate_contract_id_fk" FOREIGN KEY ("contract_id") REFERENCES "masterdata"."rate_contract"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."restaurant" ADD CONSTRAINT "restaurant_destination_id_destination_id_fk" FOREIGN KEY ("destination_id") REFERENCES "masterdata"."destination"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."restaurant_closed_day" ADD CONSTRAINT "restaurant_closed_day_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "masterdata"."restaurant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."restaurant_dietary" ADD CONSTRAINT "restaurant_dietary_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "masterdata"."restaurant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."restaurant_dietary" ADD CONSTRAINT "restaurant_dietary_dietary_id_dietary_category_id_fk" FOREIGN KEY ("dietary_id") REFERENCES "masterdata"."dietary_category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."room_rate" ADD CONSTRAINT "room_rate_period_id_rate_period_id_fk" FOREIGN KEY ("period_id") REFERENCES "masterdata"."rate_period"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."room_rate" ADD CONSTRAINT "room_rate_room_id_property_room_id_fk" FOREIGN KEY ("room_id") REFERENCES "masterdata"."property_room"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."site_tour_package_site" ADD CONSTRAINT "site_tour_package_site_package_id_site_tour_package_id_fk" FOREIGN KEY ("package_id") REFERENCES "masterdata"."site_tour_package"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."site_tour_package_site" ADD CONSTRAINT "site_tour_package_site_attraction_id_attraction_id_fk" FOREIGN KEY ("attraction_id") REFERENCES "masterdata"."attraction"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "masterdata"."vehicle" ADD CONSTRAINT "vehicle_type_id_vehicle_type_id_fk" FOREIGN KEY ("type_id") REFERENCES "masterdata"."vehicle_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attraction_destination_idx" ON "masterdata"."attraction" USING btree ("destination_id");--> statement-breakpoint
CREATE INDEX "guide_name_idx" ON "masterdata"."guide" USING btree ("name");--> statement-breakpoint
CREATE INDEX "location_distance_pair_idx" ON "masterdata"."location_distance" USING btree ("from_id","to_id");--> statement-breakpoint
CREATE INDEX "property_destination_idx" ON "masterdata"."property" USING btree ("destination_id");--> statement-breakpoint
CREATE INDEX "property_name_idx" ON "masterdata"."property" USING btree ("name");--> statement-breakpoint
CREATE INDEX "property_child_rule_property_idx" ON "masterdata"."property_child_rule" USING btree ("property_id");--> statement-breakpoint
CREATE INDEX "property_room_property_idx" ON "masterdata"."property_room" USING btree ("property_id");--> statement-breakpoint
CREATE INDEX "rate_lookup_idx" ON "masterdata"."rate" USING btree ("family","subject_id");--> statement-breakpoint
CREATE INDEX "rate_cancellation_contract_idx" ON "masterdata"."rate_cancellation_rule" USING btree ("contract_id");--> statement-breakpoint
CREATE INDEX "rate_child_policy_contract_idx" ON "masterdata"."rate_child_policy" USING btree ("contract_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rate_contract_key_idx" ON "masterdata"."rate_contract" USING btree ("external_key");--> statement-breakpoint
CREATE INDEX "rate_contract_property_idx" ON "masterdata"."rate_contract" USING btree ("property_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rate_period_label_idx" ON "masterdata"."rate_period" USING btree ("contract_id","label");--> statement-breakpoint
CREATE INDEX "rate_stay_rule_contract_idx" ON "masterdata"."rate_stay_rule" USING btree ("contract_id");--> statement-breakpoint
CREATE INDEX "rate_supplement_contract_idx" ON "masterdata"."rate_supplement" USING btree ("contract_id");--> statement-breakpoint
CREATE INDEX "rate_sync_run_started_idx" ON "masterdata"."rate_sync_run" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "room_rate_period_idx" ON "masterdata"."room_rate" USING btree ("period_id");--> statement-breakpoint
CREATE INDEX "room_rate_room_idx" ON "masterdata"."room_rate" USING btree ("room_id");--> statement-breakpoint
CREATE UNIQUE INDEX "room_rate_open_idx" ON "masterdata"."room_rate" USING btree ("period_id","room_id",coalesce("meal_plan", ''),"occupancy") WHERE "masterdata"."room_rate"."superseded_at" is null;--> statement-breakpoint
CREATE INDEX "vehicle_type_idx" ON "masterdata"."vehicle" USING btree ("type_id");