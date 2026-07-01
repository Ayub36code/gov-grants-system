-- Initialize the database
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";  -- For full-text search

-- Performance indexes will be created by Prisma migrations
-- This file runs once on first container start
