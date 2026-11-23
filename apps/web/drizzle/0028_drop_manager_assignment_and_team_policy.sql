ALTER TABLE "quotation"."team_policy" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "quotation"."team_policy" CASCADE;--> statement-breakpoint
ALTER TABLE "identity"."users" DROP CONSTRAINT "users_manager_id_users_id_fk";
--> statement-breakpoint
DROP INDEX "identity"."users_manager_idx";--> statement-breakpoint
ALTER TABLE "identity"."users" DROP COLUMN "manager_id";