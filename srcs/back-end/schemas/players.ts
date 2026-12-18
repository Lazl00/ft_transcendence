import { idParams, idSchema } from "./common";

// Schema to update a player profile
// avatar_path is not here on purpose: it's only set by PUT /api/players/:id/avatar
export const updatePlayerProfileSchema = {
    params: idParams,
    body: {
        type: 'object',
        properties: {
            username: {type: 'string', minLength: 1, maxLength: 32},
            email: {type: 'string', format: 'email', maxLength: 254},
        },
        minProperties: 1,
        additionalProperties: false,
    }
};

// Schema to equip a skin the player owns (PUT /api/players/:id/skin)
// Ownership and type 'SKIN' are checked in the route, not here
export const equipSkinSchema = {
    params: idParams,
    body: {
        type: 'object',
        properties: {
            itemID: idSchema,
        },
        required: ['itemID'],
        additionalProperties: false,
    }
};
