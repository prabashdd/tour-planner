CREATE SCHEMA "notification";
--> statement-breakpoint
CREATE TABLE "notification"."inbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"link" text,
	"event_id" uuid,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notification"."log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"channel" text NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"content_ref" text,
	"user_id" text,
	"address" text,
	"status" text NOT NULL,
	"detail" text,
	"event_id" uuid
);
--> statement-breakpoint
CREATE TABLE "shared"."domain_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"type" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"processed_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text
);
--> statement-breakpoint
ALTER TABLE "shared"."email_outbox" ADD COLUMN "kind" text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "shared"."email_outbox" ADD COLUMN "ref" text;--> statement-breakpoint
ALTER TABLE "shared"."email_outbox" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "shared"."email_outbox" ADD COLUMN "event_id" uuid;--> statement-breakpoint
CREATE INDEX "inbox_user_idx" ON "notification"."inbox" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "log_at_idx" ON "notification"."log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "log_user_idx" ON "notification"."log" USING btree ("user_id","at");--> statement-breakpoint
CREATE INDEX "domain_event_pending_idx" ON "shared"."domain_event" USING btree ("processed_at","at");