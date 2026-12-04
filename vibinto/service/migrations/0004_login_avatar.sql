ALTER TABLE users DROP CONSTRAINT users_login_valid;
ALTER TABLE users ADD CONSTRAINT users_login_valid CHECK (login ~ '^[A-Za-z0-9_$]{1,64}$');

CREATE TABLE avatars (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    image BYTEA NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 1048576)
);
