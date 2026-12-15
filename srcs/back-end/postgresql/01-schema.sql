-- Create the players TABLE
CREATE TABLE players (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(32) UNIQUE NOT NULL,
    level SMALLINT NOT NULL DEFAULT 1,
    xp INT NOT NULL DEFAULT 0,
    money INT NOT NULL DEFAULT 0 CHECK (MONEY >= 0),
    wins INT NOT NULL DEFAULT 0 CHECK (wins >= 0),
    losses INT NOT NULL DEFAULT 0 CHECK (losses >= 0),
    winrate DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (winrate BETWEEN 0 AND 1), -- wins / (wins + losses)
    avatar_path VARCHAR(255) NOT NULL DEFAULT '/avatars/defaults/default1.png',
    equipped_skin_id INT  -- NULL = default skin (Rose); foreign key added after shop_items is created
);

-- Login credentials, kept out of the players table so profile queries can never return them
-- One row per player who logs in with a password (a future 42 OAuth table would sit next to it)
-- password_hash is an argon2id encoded string: $argon2id$v=19$m=..,t=..,p=..$<salt>$<hash>
-- The salt and the hashing settings are stored inside it
CREATE TABLE player_credentials (
    player_id INT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Login sessions: the browser keeps a random token in an httpOnly cookie,
-- only its sha256 is stored here, so a database leak doesn't give usable sessions
CREATE TABLE sessions (
    token_hash CHAR(64) PRIMARY KEY,
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);

-- Makes "all sessions of player X" fast (cleanup of expired sessions on login)
CREATE INDEX sessions_player_id ON sessions (player_id);

-- Create the friendlist TABLE
-- player1 = the player who sent the invite, player2 = the one who received it
CREATE TABLE friendlist (
    player1 INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    player2 INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    invite_status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (invite_status IN ('pending', 'accepted')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (player1, player2),
    CHECK (player1 <> player2)
);

-- In the case where p1 invite p2, and p2 invite p1, this would lead to having two rows, as the ids are swapped
-- This fixes it by creating a list sorted by the smallest id, so no duplicate invites can happen
CREATE UNIQUE INDEX friendlist_pair_unique
    ON friendlist (LEAST(player1, player2), GREATEST(player1, player2));

-- PRIMARY KEY in the table sorts by the player1 id, so if trying to search for who invited a player (player2),
-- Postgres would have to read the whole table. This creates a list sorted by player2 to make it fast
-- (e.g. showing a player's received friend requests)
CREATE INDEX friendlist_player2_id ON friendlist (player2);

-- Persisted direct messages between accepted friends
CREATE TABLE chat_messages (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sender_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    recipient_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    body VARCHAR(2000) NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (sender_id <> recipient_id)
);

CREATE INDEX chat_messages_pair_order
    ON chat_messages (LEAST(sender_id, recipient_id), GREATEST(sender_id, recipient_id), id);

-- Create the shop_items table
CREATE TABLE shop_items (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(64) NOT NULL UNIQUE,
    type VARCHAR(16) NOT NULL
        CHECK (type IN ('SKIN', 'ANIMATION', 'EMOTE', 'BANNER')),
    price INT NOT NULL CHECK (price >= 0),
    asset_path VARCHAR(255) NOT NULL
);

-- players is created before shop_items, so its link to the equipped skin is added here
-- Deleting the item from the shop puts the player back on the default skin
ALTER TABLE players ADD FOREIGN KEY (equipped_skin_id) REFERENCES shop_items(id) ON DELETE SET NULL;

-- Ownership: which player owns which item (many-to-many)
-- The PK (player_id, item_id) prevents buying the same item twice
-- and makes "everything player X owns" fast
CREATE TABLE players_items (
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    item_id   INT NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
    acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, item_id)
);

-- PK is sorted by player_id; this index makes "who owns item Y" fast
CREATE INDEX player_items_item_id ON players_items (item_id);

-- Create the achievements table
-- unlock_condition is the text shown to the player ("Win your first match")
-- stat + threshold is what the server checks: the achievement unlocks when the player's stat >= threshold
-- The stats are checked at the end of each match (PATCH /match_history/:id)
CREATE TABLE achievements (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(64) NOT NULL UNIQUE,
    unlock_condition VARCHAR(255) NOT NULL,
    stat VARCHAR(16) NOT NULL
        CHECK (stat IN ('wins', 'losses', 'games_played', 'xp', 'level', 'money')),
    threshold INT NOT NULL CHECK (threshold > 0)
);

-- Create the players_achievements table
CREATE TABLE players_achievements (
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    achievement_id INT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
    acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, achievement_id)
);

-- Create the match history table
CREATE TABLE match_history (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    gamemode VARCHAR(16) NOT NULL DEFAULT 'CLASSIC'
        CHECK (gamemode IN ('CLASSIC', 'ONLINE')),   -- ONLINE: created and closed by the game server only
    status VARCHAR(16) NOT NULL DEFAULT 'STARTED'
        CHECK (status IN ('STARTED', 'FINISHED', 'ABANDONED', 'CANCELED')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ,
    CHECK (finished_at >= started_at)
);

-- Who played in which match, and their result (many-to-many)
-- The PK prevents adding the same player twice to a match
CREATE TABLE player_history (
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    match_id  INT NOT NULL REFERENCES match_history(id) ON DELETE CASCADE,
    is_winner BOOLEAN NOT NULL DEFAULT false,
    finish_time_ms INT CHECK (finish_time_ms IS NULL OR finish_time_ms >= 0), -- winner's time, measured by the server
    PRIMARY KEY (player_id, match_id)
);

-- PK is sorted by player_id; this index makes "who played in match Y" fast
CREATE INDEX player_history_match_id ON player_history (match_id);

-- Leaderboard queries
CREATE INDEX players_wins_idx ON players (wins DESC);
CREATE INDEX players_level_idx ON players (level DESC, xp DESC);
