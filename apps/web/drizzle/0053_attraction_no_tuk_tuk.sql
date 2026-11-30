ALTER TABLE "masterdata"."attraction" ADD COLUMN "no_tuk_tuk" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- ADR 0066: the city tours and the tuk-tuk rides never ask "Tuk Tuk or walk" (Colombo City Tour, Kandy City Tour, Colombo Ride by Tuk-Tuk, Tuk Tuk Ride In Kandy and any like them).
UPDATE masterdata.attraction SET no_tuk_tuk = true WHERE tuk_tuk = false AND (name ILIKE '%city tour%' OR name ILIKE '%tuk%tuk%ride%' OR name ILIKE '%ride%tuk%tuk%');
