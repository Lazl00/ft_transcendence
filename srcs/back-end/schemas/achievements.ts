// Schema for achievements creation
export const createAchievementsSchema = {
    body: {
        type: 'object',
        properties: {
            name: {type: 'string', minLength: 1, maxLength: 64},
            unlock_condition: {type: 'string', minLength: 1, maxLength: 255},
            stat: {type: 'string', enum: ['wins', 'losses', 'games_played', 'xp', 'level', 'money']},
            threshold: {type: 'integer', minimum: 1, maximum: 2147483647},
        },
        required: ['name', 'unlock_condition', 'stat', 'threshold'],
        additionalProperties: false,
    }
};
