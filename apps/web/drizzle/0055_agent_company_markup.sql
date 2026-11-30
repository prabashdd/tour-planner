CREATE TABLE "masterdata"."agent_company_markup" (
	"company_id" uuid PRIMARY KEY NOT NULL,
	"markup_percent" numeric(5, 2) NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_company_markup_range" CHECK ("masterdata"."agent_company_markup"."markup_percent" >= 0 and "masterdata"."agent_company_markup"."markup_percent" <= 100)
);
