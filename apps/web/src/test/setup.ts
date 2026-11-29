// Point every test worker at the test database before any module reads the environment.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/serene_travels_test";
process.env.APP_ENV = "local";
process.env.COSTING_SHEET_ENABLED = "true"; // the costing sheet is off by default (ADR 0057); its tests run with it on
process.env.APP_URL = "http://localhost:3000";
// Uploaded pictures go to a folder on D (never the real Blob store) while testing.
process.env.UPLOADS_DIR = `${process.cwd()}/.data/test-uploads/${process.pid}`; // one folder per test worker, emptied by resetDatabase
delete process.env.BLOB_READ_WRITE_TOKEN;
