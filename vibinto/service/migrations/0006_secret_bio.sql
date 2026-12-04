-- Private training field. The checker may place a flag here for every seventh
-- profile (user_id divisible by 7). It is exposed only to the profile owner via
-- GET /api/me and never in public cards.
ALTER TABLE profiles ADD COLUMN secret_bio TEXT NOT NULL DEFAULT '';

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_secret_bio_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_secret_bio_check
    CHECK (char_length(secret_bio) <= 4096);
