INSERT INTO achievements (name, unlock_condition, stat, threshold) VALUES
    ('First win', 'Get your first win', 'wins', 1),
    ('First loss', 'Get your first loss', 'losses', 1),
    ('Rookie', 'Win 5 matches', 'wins', 5),
    ('Advanced', 'Win 10 matches', 'wins', 10),
    ('Legend', 'Win 100 matches', 'wins', 100),
    ('Grinder', 'Reach level 100', 'level', 100),
    ('Skill issue', 'Loose 50 matches', 'losses', 50);

-- Skins: asset_path is the idle sprite sheet, the folder name is the skin id used by the game
INSERT INTO shop_items (name, type, price, asset_path) VALUES
    ('Rose', 'SKIN', 0, '/player/rose/idle.png'),
    ('Saule', 'SKIN', 100, '/player/vert/idle.png'),
    ('Azur', 'SKIN', 200, '/player/bleu/idle.png'),
    ('Lilas', 'SKIN', 500, '/player/violet/idle.png'),
    ('Corail', 'SKIN', 1000, '/player/orange/idle.png'),
    ('Argent', 'SKIN', 1500, '/player/gris/idle.png'),
    ('Toxyc', 'SKIN', 1530, '/player/toxyc/idle.png'),
    ('Sepia', 'SKIN', 1881, '/player/sepia/idle.png'),
    ('Noir', 'SKIN', 2500, '/player/noir/idle.png'),
    ('Or Rose', 'SKIN', 10000, '/player/or_rose/idle.png');
