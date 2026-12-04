CREATE TABLE IF NOT EXISTS users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    login TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    CONSTRAINT users_login_valid CHECK (login ~ '^[A-Za-z0-9_]{3,64}$')
);

CREATE TABLE IF NOT EXISTS profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
    age SMALLINT NOT NULL CHECK (age BETWEEN 18 AND 120),
    description TEXT NOT NULL CHECK (char_length(description) <= 500),
    photo_id SMALLINT NOT NULL CHECK (photo_id BETWEEN 1 AND 20),
    note TEXT NOT NULL CHECK (char_length(note) <= 4096)
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS chats (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user1 BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user2 BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT chats_ordered CHECK (user1 < user2),
    CONSTRAINT chats_pair_unique UNIQUE (user1, user2)
);

CREATE TABLE IF NOT EXISTS messages (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    chat_id BIGINT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    sender_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_chat_id_id_idx ON messages(chat_id, id);

CREATE OR REPLACE FUNCTION ensure_message_sender_in_chat() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM chats
        WHERE id = NEW.chat_id AND (user1 = NEW.sender_id OR user2 = NEW.sender_id)
    ) THEN
        RAISE EXCEPTION 'message sender is not a chat participant' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER messages_sender_is_participant
BEFORE INSERT OR UPDATE OF chat_id, sender_id ON messages
FOR EACH ROW EXECUTE FUNCTION ensure_message_sender_in_chat();
