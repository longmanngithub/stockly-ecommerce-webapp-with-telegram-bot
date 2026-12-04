-- Stockly PostgreSQL Schema Isolation (Local Docker & Postgres 16)
-- Rule: Each service owns its own schema and never reads another service's tables directly.

CREATE SCHEMA IF NOT EXISTS inventory;
CREATE SCHEMA IF NOT EXISTS orders;
CREATE SCHEMA IF NOT EXISTS reports;
CREATE SCHEMA IF NOT EXISTS integrations;
