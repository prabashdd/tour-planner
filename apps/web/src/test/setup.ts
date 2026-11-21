// Point every test worker at the test database before any module reads the environment.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/serene_travels_test";
process.env.APP_ENV = "local";
process.env.APP_URL = "http://localhost:3000";
