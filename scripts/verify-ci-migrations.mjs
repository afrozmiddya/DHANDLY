import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

const dbUrl = process.env.TEST_DATABASE_URL;
if (!dbUrl) {
  console.error("TEST_DATABASE_URL is required");
  process.exit(1);
}

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
const migrationFiles = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const client = new Client({ connectionString: dbUrl });
await client.connect();

try {
  const versionRes = await client.query("SELECT version()");
  console.log("PostgreSQL version:", versionRes.rows[0].version);

  await client.query(`
    DROP SCHEMA IF EXISTS public CASCADE;
    CREATE SCHEMA public;
    GRANT ALL ON SCHEMA public TO postgres;
    GRANT ALL ON SCHEMA public TO public;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (
      id uuid PRIMARY KEY,
      email text,
      raw_app_meta_data jsonb DEFAULT '{}'::jsonb
    );
    ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email text;
    ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS raw_app_meta_data jsonb DEFAULT '{}'::jsonb;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
    END $$;
  `);

  for (const file of migrationFiles) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    await client.query(sql);
    console.log("Applied migration:", file);
  }

  // Verify idempotency of 0016 and 0017
  for (const file of ["0016_user_language_preference.sql", "0017_schema_readiness_language_check.sql"]) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    await client.query(sql);
    console.log("Re-applied idempotent migration:", file);
  }

  const readiness = await client.query("SELECT public.check_schema_readiness() AS result");
  const result = readiness.rows[0]?.result;
  console.log("check_schema_readiness():", JSON.stringify(result));
  if (!result?.ready) {
    console.error("Schema readiness check failed:", result);
    process.exit(1);
  }
} finally {
  await client.end();
}
