-- Gmail connections now belong to signed-in users, the rows of "user" from
-- 0002_auth.sql, and are deleted with them.
--
-- Before sign-in existed, the one connection was saved under the placeholder
-- ID 'local-development-user', which matches no user. Rows like that are
-- removed so the link can be added; reconnect Gmail after signing in.
DELETE FROM mailbox_connections
WHERE user_id NOT IN (SELECT "id" FROM "user");

ALTER TABLE mailbox_connections
  ADD CONSTRAINT mailbox_connections_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES "user" ("id") ON DELETE CASCADE;
