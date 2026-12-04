-- sqlx applies migrations transactionally. Only the age column is transformed.
-- Keep existing ages 18..20; map older ages deterministically to that range.
UPDATE profiles
SET age = 18 + ((age - 18) % 3)
WHERE age NOT BETWEEN 18 AND 20;

ALTER TABLE profiles DROP CONSTRAINT profiles_age_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_age_check CHECK (age BETWEEN 18 AND 20);
