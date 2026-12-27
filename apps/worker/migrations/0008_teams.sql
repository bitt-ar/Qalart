-- Qalart v2.0 Teams, Caller Identity & instant leave/kick eviction (Ticket #24)
-- Locked migration number: 0008 (0007 is strictly reserved for Ticket #23).
-- Adds owner_email on stores (excluded from v_public_stores) for invitee FCM lookup,
-- plus teams, team_members, and team_invitations.

ALTER TABLE stores
  ADD COLUMN owner_email TEXT CHECK (owner_email IS NULL OR length(owner_email) <= 254);

CREATE INDEX IF NOT EXISTS idx_stores_owner_email_lower
  ON stores (lower(owner_email))
  WHERE owner_email IS NOT NULL;

CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 120),
  logo_key TEXT NOT NULL DEFAULT 'users' CHECK (length(logo_key) BETWEEN 1 AND 80),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_teams_owner_uid
  ON teams (owner_uid);

CREATE TABLE IF NOT EXISTS team_members (
  team_id TEXT NOT NULL,
  member_uid TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '' CHECK (length(email) <= 254),
  display_name TEXT NOT NULL DEFAULT '' CHECK (length(display_name) <= 48),
  caller_identity TEXT NOT NULL DEFAULT '' CHECK (length(caller_identity) <= 48),
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (team_id, member_uid),
  FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_team_members_member_team
  ON team_members (member_uid, team_id);

CREATE TABLE IF NOT EXISTS team_invitations (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL,
  inviter_uid TEXT NOT NULL,
  invitee_email TEXT NOT NULL CHECK (length(invitee_email) BETWEEN 3 AND 254 AND invitee_email = lower(invitee_email)),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at INTEGER NOT NULL,
  responded_at INTEGER,
  FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_team_invitations_invitee_status
  ON team_invitations (invitee_email, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_team_invitations_pending_unique
  ON team_invitations (team_id, invitee_email)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_queues_team_status
  ON queues (team_id, status)
  WHERE team_id IS NOT NULL;
