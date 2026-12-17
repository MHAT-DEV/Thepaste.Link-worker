import { applyD1Migrations, env } from 'cloudflare:test';

// Runs outside per-test storage isolation; applyD1Migrations is idempotent.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
