-- Migration 0011: Performance & query-coverage indexes for Hub Month aggregates and Team Invitations.
-- Covers:
--   1. tickets (queue_id, created_at) for date-window ops/peak-hour/sub-queue/caller aggregates in HubView.
--   2. team_invitations (team_id, lower(invitee_email)) for duplicate/re-invite lookups.

CREATE INDEX IF NOT EXISTS idx_tickets_queue_created
  ON tickets (queue_id, created_at);

CREATE INDEX IF NOT EXISTS idx_team_invitations_team_email_lower
  ON team_invitations (team_id, lower(invitee_email));
