CREATE TABLE IF NOT EXISTS whatsapp_outbox (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  customer_id TEXT,
  payload TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  provider_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  first_attempt INTEGER,
  next_attempt INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS whatsapp_due ON whatsapp_outbox(status, next_attempt);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS whatsapp_provider ON whatsapp_outbox(provider_id);
