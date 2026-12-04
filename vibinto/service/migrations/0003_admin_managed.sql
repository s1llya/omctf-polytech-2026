ALTER TABLE users ADD COLUMN admin_managed BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE users SET admin_managed=TRUE WHERE login='admin' AND is_admin=TRUE;
