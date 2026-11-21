-- Photos of a chosen hotel or attraction while planning are for Agents (and Head Office, which holds every permission).
-- Kept in step with DEFAULT_ROLE_PERMISSIONS by a unit test.
INSERT INTO "identity"."role_permissions" ("role", "permission") VALUES
  ('ADMIN', 'place_photos_view_access'),
  ('AGENT', 'place_photos_view_access')
ON CONFLICT DO NOTHING;
