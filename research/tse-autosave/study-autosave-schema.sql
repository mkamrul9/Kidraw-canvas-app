-- Apply separately before deploying the study-board integration.
-- This table is limited to study records and leaves existing board schemas intact.
CREATE TABLE IF NOT EXISTS "StudyAutosave" (
  "boardId" TEXT PRIMARY KEY REFERENCES "Board"(id) ON DELETE CASCADE,
  "version" INTEGER NOT NULL DEFAULT 0,
  "lastOperation" TEXT,
  "lastPayload" JSONB
);
