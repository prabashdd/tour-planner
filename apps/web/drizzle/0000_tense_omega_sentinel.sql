CREATE SCHEMA "shared";
--> statement-breakpoint
CREATE TABLE "shared"."audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" text NOT NULL,
	"detail" jsonb
);
--> statement-breakpoint
CREATE INDEX "audit_log_subject_idx" ON "shared"."audit_log" USING btree ("subject_type","subject_id","at");