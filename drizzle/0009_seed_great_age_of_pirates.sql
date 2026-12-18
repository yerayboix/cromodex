-- Seed: One Piece — Great Age of Pirates (Panini trading cards).
-- Its card codes (1–250, G1–G25, B1–B5 and the C/R parallels) are defined
-- in src/lib/collections.ts.
INSERT INTO app.collections (slug, name)
VALUES ('great-age-of-pirates', 'One Piece — Great Age of Pirates')
ON CONFLICT (slug) DO NOTHING;
