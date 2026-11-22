DROP TABLE "masterdata"."city_tour" CASCADE;--> statement-breakpoint
DROP TABLE "masterdata"."city_tour_stop" CASCADE;
--> statement-breakpoint
-- Who may manage city tours (ADR 0015). Kept in step with DEFAULT_ROLE_PERMISSIONS by a unit test.
INSERT INTO "identity"."role_permissions" ("role", "permission") VALUES
  ('ADMIN', 'citytours_manage_access'),
  ('MANAGER', 'citytours_manage_access')
ON CONFLICT DO NOTHING;
