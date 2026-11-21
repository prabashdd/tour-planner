CREATE SCHEMA "booking";
--> statement-breakpoint
CREATE TABLE "booking"."clash_override" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" integer NOT NULL,
	"key" text NOT NULL,
	"reason" text NOT NULL,
	"by_user" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking"."client_link" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"token" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_viewed_at" timestamp with time zone,
	"views" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "client_link_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "booking"."invoice" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" integer NOT NULL,
	"number" text NOT NULL,
	"version" smallint NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"issued_by" text NOT NULL,
	"total_cents" bigint NOT NULL,
	"note" text,
	"pdf" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking"."invoice_counter" (
	"scope" text PRIMARY KEY NOT NULL,
	"last" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking"."reservation" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"vehicle_type_id" integer,
	"vehicle_id" integer,
	"driver_id" integer,
	"lead_name" text DEFAULT '' NOT NULL,
	"lead_email" text DEFAULT '' NOT NULL,
	"lead_phone" text DEFAULT '' NOT NULL,
	"requests" text DEFAULT '' NOT NULL,
	"converted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"converted_by" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	"invoice_number" text,
	"settled_at" timestamp with time zone,
	"settled_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking"."reservation_guest" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" integer NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"nationality" text DEFAULT '' NOT NULL,
	"kind" text DEFAULT 'ADULT' NOT NULL,
	CONSTRAINT "reservation_guest_kind" CHECK ("booking"."reservation_guest"."kind" in ('ADULT', 'KID', 'INFANT'))
);
--> statement-breakpoint
CREATE TABLE "booking"."reservation_room" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" integer NOT NULL,
	"property_id" integer NOT NULL,
	"room_id" integer NOT NULL,
	"check_in" date NOT NULL,
	"check_out" date NOT NULL,
	"rooms" smallint DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quotation"."package_template" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"plan" jsonb NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking"."clash_override" ADD CONSTRAINT "clash_override_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking"."invoice" ADD CONSTRAINT "invoice_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking"."reservation_guest" ADD CONSTRAINT "reservation_guest_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking"."reservation_room" ADD CONSTRAINT "reservation_room_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "booking"."reservation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clash_override_key_idx" ON "booking"."clash_override" USING btree ("reservation_id","key");--> statement-breakpoint
CREATE INDEX "client_link_quotation_idx" ON "booking"."client_link" USING btree ("quotation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_number_version_idx" ON "booking"."invoice" USING btree ("number","version");--> statement-breakpoint
CREATE INDEX "invoice_reservation_idx" ON "booking"."invoice" USING btree ("reservation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reservation_quotation_idx" ON "booking"."reservation" USING btree ("quotation_id");--> statement-breakpoint
CREATE INDEX "reservation_dates_idx" ON "booking"."reservation" USING btree ("active","start_date","end_date");--> statement-breakpoint
CREATE INDEX "reservation_guest_idx" ON "booking"."reservation_guest" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "reservation_room_idx" ON "booking"."reservation_room" USING btree ("room_id","check_in","check_out");--> statement-breakpoint
CREATE INDEX "reservation_room_res_idx" ON "booking"."reservation_room" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "package_template_owner_idx" ON "quotation"."package_template" USING btree ("owner_id");
--> statement-breakpoint
-- Who may do what with a booking (ADR 0012). Kept in step with DEFAULT_ROLE_PERMISSIONS by a unit test.
INSERT INTO "identity"."role_permissions" ("role", "permission") VALUES
  ('ADMIN', 'booking_operations_access'),
  ('MANAGER', 'booking_manage_access'),
  ('MANAGER', 'booking_operations_access')
ON CONFLICT DO NOTHING;
