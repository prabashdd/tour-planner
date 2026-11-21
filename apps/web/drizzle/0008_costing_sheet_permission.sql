-- The costing sheet view of a quotation is for Managers and Head Office (kept in step with DEFAULT_ROLE_PERMISSIONS by a unit test).
INSERT INTO "identity"."role_permissions" ("role", "permission") VALUES
  ('ADMIN', 'quotation_costing_sheet_access'),
  ('MANAGER', 'quotation_costing_sheet_access')
ON CONFLICT DO NOTHING;
