-- ADR 0040: three office roles (Reservation, Transport, Accounts) and the permissions that split the booking between them.
ALTER TABLE "identity"."users" DROP CONSTRAINT "users_role_check";--> statement-breakpoint
ALTER TABLE "identity"."users" ADD CONSTRAINT "users_role_check" CHECK ("identity"."users"."role" in ('ADMIN', 'MANAGER', 'AGENT', 'RESERVATION', 'TRANSPORT', 'ACCOUNTS'));--> statement-breakpoint
-- kept in step with DEFAULT_ROLE_PERMISSIONS by a unit test
INSERT INTO "identity"."role_permissions" ("role", "permission") VALUES
  ('ADMIN', 'booking_reservations_access'),
  ('ADMIN', 'booking_transport_access'),
  ('ADMIN', 'booking_accounts_access'),
  ('ADMIN', 'quotation_prices_view_access'),
  ('MANAGER', 'quotation_prices_view_access'),
  ('MANAGER', 'booking_transport_access'),
  ('MANAGER', 'booking_accounts_access'),
  ('AGENT', 'quotation_prices_view_access'),
  ('RESERVATION', 'quotation_view_team_access'),
  ('RESERVATION', 'quotation_prices_view_access'),
  ('RESERVATION', 'booking_view_team_access'),
  ('RESERVATION', 'booking_reservations_access'),
  ('RESERVATION', 'info_view_access'),
  ('TRANSPORT', 'quotation_view_team_access'),
  ('TRANSPORT', 'booking_view_team_access'),
  ('TRANSPORT', 'booking_transport_access'),
  ('TRANSPORT', 'info_view_access'),
  ('ACCOUNTS', 'quotation_view_team_access'),
  ('ACCOUNTS', 'quotation_prices_view_access'),
  ('ACCOUNTS', 'booking_view_team_access'),
  ('ACCOUNTS', 'booking_accounts_access'),
  ('ACCOUNTS', 'info_view_access')
ON CONFLICT DO NOTHING;
