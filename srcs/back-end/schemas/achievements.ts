import { idParams, idSchema } from "./common";

// Schema for achievements creation
export const createAchievementsSchema = {
    body: {
        type: 'object',
        properties: {
            name: {type: 'string', minLength: 1, maxLength: 64},
            unlock_condition: {type: 'string', minLength: 1, maxLength: 255},
        },
        required: ['name', 'unlock_condition'],
        additionalProperties: false,
    }
};

// Schema for unlocking an achievement for a player
// Player id in the URL, achievement id in the body, both within the Postgres INT range
export const unlockPlayerAchievementSchema = {
    params: idParams,
    body: {
        type: 'object',
        properties: {
            achievementID: idSchema,
        },
        required: ['achievementID'],
        additionalProperties: false,
    }
};
