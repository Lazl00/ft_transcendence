import { idParams, idSchema } from "./common";

// Schema for shop item creation
export const createShopItem = {
    body: {
        type: 'object',
        properties: {
            name: {type: 'string', minLength: 1, maxLength: 64},
            type: {type: 'string', enum: ['SKIN', 'ANIMATION', 'EMOTE', 'BANNER']},
            price: {type: 'integer', minimum: 0, maximum: 999999},
            asset_path: {type: 'string', minLength: 1, maxLength: 255},
        },
        required: ['name', 'type', 'price', 'asset_path'],
        additionalProperties: false,
    }
};

// Schema for a player buying a shop item
// Player id in the URL, item id in the body, both within the Postgres INT range
export const buyItemSchema = {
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
