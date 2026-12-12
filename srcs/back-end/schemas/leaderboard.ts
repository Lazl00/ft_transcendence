export const leaderboardSchema = {
    querystring: {
        type: 'object',
        properties: {
            by: { type: 'string', enum: ['wins', 'winrate', 'level'], default: 'wins' },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
        },
        additionalProperties: false,
    },
};
