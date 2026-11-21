CREATE SCHEMA "quotation";
--> statement-breakpoint
CREATE TABLE "quotation"."quotation" (
	"id" serial PRIMARY KEY NOT NULL,
	"reference" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"manager_id" uuid,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"client_name" text,
	"trip_type" text DEFAULT 'ROUND_TOUR' NOT NULL,
	"nationality" text,
	"start_date" date,
	"end_date" date,
	"nights" smallint,
	"adults" smallint DEFAULT 0 NOT NULL,
	"kids" smallint DEFAULT 0 NOT NULL,
	"infants" smallint DEFAULT 0 NOT NULL,
	"plan" jsonb NOT NULL,
	"priced" jsonb,
	"total_cents" bigint,
	"markup_percent" numeric(5, 2),
	"step" smallint DEFAULT 1 NOT NULL,
	"review_required" boolean DEFAULT false NOT NULL,
	"last_comment" text,
	"valid_until" date,
	"submitted_at" timestamp with time zone,
	"finalized_at" timestamp with time zone,
	"locked_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "quotation_reference_unique" UNIQUE("reference"),
	CONSTRAINT "quotation_status" CHECK ("quotation"."quotation"."status" in ('DRAFT', 'SUBMITTED', 'FINALIZED', 'CONVERTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED')),
	CONSTRAINT "quotation_trip_type" CHECK ("quotation"."quotation"."trip_type" in ('ROUND_TOUR', 'ACCOMMODATION_ONLY', 'TRANSPORT_ONLY'))
);
--> statement-breakpoint
CREATE TABLE "quotation"."quotation_counter" (
	"year" smallint PRIMARY KEY NOT NULL,
	"last" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quotation"."quotation_event" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text NOT NULL,
	"kind" text NOT NULL,
	"comment" text,
	"detail" jsonb
);
--> statement-breakpoint
CREATE TABLE "quotation"."quotation_misc_cost" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"kind" text NOT NULL,
	"misc_type_id" integer,
	"label" text NOT NULL,
	"quantity" numeric(8, 2) DEFAULT '1' NOT NULL,
	"unit_cents" bigint NOT NULL,
	"rate_source" text DEFAULT 'CONFIGURED' NOT NULL,
	"note" text,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quotation_misc_kind" CHECK ("quotation"."quotation_misc_cost"."kind" in ('MISC', 'GUIDE_ACCOMMODATION'))
);
--> statement-breakpoint
CREATE TABLE "quotation"."team_policy" (
	"manager_id" uuid PRIMARY KEY NOT NULL,
	"review_mode" text DEFAULT 'RULE' NOT NULL,
	"threshold_percent" numeric(5, 2),
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_policy_mode" CHECK ("quotation"."team_policy"."review_mode" in ('RULE', 'ALWAYS', 'NEVER'))
);
--> statement-breakpoint
ALTER TABLE "masterdata"."promotion" DROP CONSTRAINT "promotion_type";--> statement-breakpoint
ALTER TABLE "masterdata"."attraction" ADD COLUMN "visit_minutes" smallint DEFAULT 120 NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."promotion" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "masterdata"."vehicle_type" ADD COLUMN "suggest_max_capacity" smallint;--> statement-breakpoint
ALTER TABLE "quotation"."quotation_event" ADD CONSTRAINT "quotation_event_quotation_id_quotation_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "quotation"."quotation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation"."quotation_misc_cost" ADD CONSTRAINT "quotation_misc_cost_quotation_id_quotation_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "quotation"."quotation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quotation_agent_idx" ON "quotation"."quotation" USING btree ("agent_id","status");--> statement-breakpoint
CREATE INDEX "quotation_manager_idx" ON "quotation"."quotation" USING btree ("manager_id","status");--> statement-breakpoint
CREATE INDEX "quotation_status_idx" ON "quotation"."quotation" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "quotation_event_idx" ON "quotation"."quotation_event" USING btree ("quotation_id","at");--> statement-breakpoint
CREATE INDEX "quotation_misc_idx" ON "quotation"."quotation_misc_cost" USING btree ("quotation_id");--> statement-breakpoint
ALTER TABLE "masterdata"."promotion" ADD CONSTRAINT "promotion_type" CHECK ("masterdata"."promotion"."type" in ('PERCENTAGE', 'FIXED_AMOUNT', 'COMPLIMENTARY'));--> statement-breakpoint
-- The 33-seat bus is suggested up to 24 guests because luggage takes room (FRS 4.1); it can still be assigned up to 33.
UPDATE "masterdata"."vehicle_type" SET "suggest_max_capacity" = 24 WHERE "name" = 'Bus (33-seat)';
