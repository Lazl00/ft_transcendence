INSERT INTO achievements (name, unlock_condition, stat, threshold) VALUES
    ('First win', 'Get your first win', 'wins', 1),
    ('First loss', 'Get your first loss', 'losses', 1),
    ('Rookie', 'Win 5 matches', 'wins', 5),
    ('Advanced', 'Win 10 matches', 'wins', 10),
    ('Legend', 'Win 100 matches', 'wins', 100),
    ('Grinder', 'Reach level 100', 'level', 100),
    ('Skill issue', 'Loose 50 matches', 'losses', 50);
