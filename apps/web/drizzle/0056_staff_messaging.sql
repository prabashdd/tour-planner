CREATE SCHEMA "messaging";
--> statement-breakpoint
CREATE TABLE "messaging"."message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sender_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"body" text NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "message_body_length" CHECK (char_length("messaging"."message"."body") between 1 and 2000),
	CONSTRAINT "message_not_to_self" CHECK ("messaging"."message"."sender_id" <> "messaging"."message"."recipient_id")
);
--> statement-breakpoint
CREATE INDEX "message_recipient_idx" ON "messaging"."message" USING btree ("recipient_id","read_at");--> statement-breakpoint
CREATE INDEX "message_pair_idx" ON "messaging"."message" USING btree ("sender_id","recipient_id","created_at");--> statement-breakpoint
CREATE INDEX "message_created_idx" ON "messaging"."message" USING btree ("created_at");
--> statement-breakpoint
-- Who may use the staff chat (ADR 0081): the office roles, never Agents. Head Office holds every permission.
-- Kept in step with DEFAULT_ROLE_PERMISSIONS by a unit test.
INSERT INTO "identity"."role_permissions" ("role", "permission") VALUES
  ('ADMIN', 'messaging_use_access'),
  ('MANAGER', 'messaging_use_access'),
  ('RESERVATION', 'messaging_use_access'),
  ('TRANSPORT', 'messaging_use_access'),
  ('ACCOUNTS', 'messaging_use_access')
ON CONFLICT DO NOTHING;
