ALTER TABLE "masterdata"."rate_cancellation_rule" DROP CONSTRAINT "rate_cancellation_rule_contract_id_rate_contract_id_fk";
--> statement-breakpoint
ALTER TABLE "masterdata"."rate_child_policy" DROP CONSTRAINT "rate_child_policy_contract_id_rate_contract_id_fk";
--> statement-breakpoint
ALTER TABLE "masterdata"."rate_period" DROP CONSTRAINT "rate_period_contract_id_rate_contract_id_fk";
--> statement-breakpoint
ALTER TABLE "masterdata"."rate_stay_rule" DROP CONSTRAINT "rate_stay_rule_contract_id_rate_contract_id_fk";
--> statement-breakpoint
ALTER TABLE "masterdata"."rate_supplement" DROP CONSTRAINT "rate_supplement_contract_id_rate_contract_id_fk";
--> statement-breakpoint
DROP INDEX "masterdata"."rate_cancellation_contract_idx";--> statement-breakpoint
DROP INDEX "masterdata"."rate_child_policy_contract_idx";--> statement-breakpoint
DROP INDEX "masterdata"."rate_stay_rule_contract_idx";--> statement-breakpoint
DROP INDEX "masterdata"."rate_supplement_contract_idx";--> statement-breakpoint
DROP INDEX "masterdata"."rate_period_label_idx";--> statement-breakpoint
ALTER TABLE "masterdata"."rate_cancellation_rule" ALTER COLUMN "property_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_child_policy" ALTER COLUMN "property_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_period" ALTER COLUMN "property_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_stay_rule" ALTER COLUMN "property_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "masterdata"."rate_supplement" ALTER COLUMN "property_id" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "rate_cancellation_property_idx" ON "masterdata"."rate_cancellation_rule" USING btree ("property_id");--> statement-breakpoint
CREATE INDEX "rate_child_policy_property_idx" ON "masterdata"."rate_child_policy" USING btree ("property_id");--> statement-breakpoint
CREATE INDEX "rate_stay_rule_property_idx" ON "masterdata"."rate_stay_rule" USING btree ("property_id");--> statement-breakpoint
CREATE INDEX "rate_supplement_property_idx" ON "masterdata"."rate_supplement" USING btree ("property_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rate_period_label_idx" ON "masterdata"."rate_period" USING btree ("property_id","label");--> statement-breakpoint
ALTER TABLE "masterdata"."rate_cancellation_rule" DROP COLUMN "contract_id";--> statement-breakpoint
ALTER TABLE "masterdata"."rate_child_policy" DROP COLUMN "contract_id";--> statement-breakpoint
ALTER TABLE "masterdata"."rate_period" DROP COLUMN "contract_id";--> statement-breakpoint
ALTER TABLE "masterdata"."rate_stay_rule" DROP COLUMN "contract_id";--> statement-breakpoint
ALTER TABLE "masterdata"."rate_supplement" DROP COLUMN "contract_id";--> statement-breakpoint
DROP TABLE "masterdata"."rate_contract";
