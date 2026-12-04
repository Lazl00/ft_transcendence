import { idParams } from "./common";

// Shared schema for player creation
export const createPlayerSchema = {
    body: {
        type: 'object',
        properties: {
            username: {type: 'string', minLength: 1, maxLength: 32}},
        required: ['username'],
        additionalProperties: false,
    }
};

// Schema to update a player profile
// avatar_path is not here on purpose: it's only set by PUT /api/players/:id/avatar
export const updatePlayerProfileSchema = {
    params: idParams,
    body: {
        type: 'object',
        properties: {
            username: {type: 'string', minLength: 1, maxLength: 32},
        },
        required: ['username'],
        additionalProperties: false,
    }
};
