INSERT INTO achievements (name, unlock_condition, stat, threshold) VALUES
    ('First win', 'Get your first win', 'wins', 1),
    ('First loss', 'Get your first loss', 'losses', 1),
    ('Rookie', 'Win 5 matches', 'wins', 5),
    ('Advanced', 'Win 10 matches', 'wins', 10),
    ('Legend', 'Win 100 matches', 'wins', 100),
    ('Grinder', 'Reach level 100', 'level', 100),
    ('Skill issue', 'Loose 50 matches', 'losses', 50);

-- Skins: asset_path is the idle sprite sheet; the sprite folder has the same name as the skin,
-- the game loads public/player/<name>/
INSERT INTO shop_items (name, type, price, asset_path) VALUES
    ('Rose', 'SKIN', 0, '/player/Rose/idle.png'),
    ('Saule', 'SKIN', 100, '/player/Saule/idle.png'),
    ('Azur', 'SKIN', 200, '/player/Azur/idle.png'),
    ('Lilas', 'SKIN', 500, '/player/Lilas/idle.png'),
    ('Corail', 'SKIN', 1000, '/player/Corail/idle.png'),
    ('Argent', 'SKIN', 1500, '/player/Argent/idle.png'),
    ('Toxyc', 'SKIN', 1530, '/player/Toxyc/idle.png'),
    ('Sepia', 'SKIN', 1881, '/player/Sepia/idle.png'),
    ('Noir', 'SKIN', 2500, '/player/Noir/idle.png'),
    ('Metadev', 'SKIN', 10000, '/player/Metadev/idle.png'),
    ('Croquis', 'SKIN', 10000, '/player/Croquis/idle.png'),
    ('Or Rose', 'SKIN', 10000, '/player/Or Rose/idle.png');
