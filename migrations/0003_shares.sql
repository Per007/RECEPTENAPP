-- Gedeelde recepten (korte deellinks). id = hash van de inhoud, dus hetzelfde
-- recept opnieuw delen geeft dezelfde link en geen extra rij.
CREATE TABLE shares (
	id TEXT PRIMARY KEY,
	data TEXT NOT NULL,
	created_at TEXT NOT NULL
);
