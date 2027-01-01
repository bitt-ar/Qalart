-- Team member permissions default to todays member rights (edit orders and remove guests)
ALTER TABLE team_members ADD COLUMN can_edit_orders INTEGER NOT NULL DEFAULT 1 CHECK (can_edit_orders IN (0, 1));
ALTER TABLE team_members ADD COLUMN can_remove_guests INTEGER NOT NULL DEFAULT 1 CHECK (can_remove_guests IN (0, 1));
ALTER TABLE team_members ADD COLUMN can_manage_queue INTEGER NOT NULL DEFAULT 0 CHECK (can_manage_queue IN (0, 1));
ALTER TABLE team_members ADD COLUMN can_manage_sub_queues INTEGER NOT NULL DEFAULT 0 CHECK (can_manage_sub_queues IN (0, 1));
