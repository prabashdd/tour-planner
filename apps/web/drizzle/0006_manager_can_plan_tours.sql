-- Managers may plan tours and build quotations of their own (Head Office decision, Phase 3 follow-up).
-- Kept in step with DEFAULT_ROLE_PERMISSIONS by a unit test.
INSERT INTO "identity"."role_permissions" ("role", "permission") VALUES
  ('MANAGER', 'quotation_create_access')
ON CONFLICT DO NOTHING;
