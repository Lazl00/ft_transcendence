import { FastifyPluginAsync } from "fastify";
import { playerParamsSchema } from "../schemas/common";
import { createShopItem, buyItemSchema } from "../schemas/shop";
import { isSelf } from "../plugins/auth";

// Shop items and player inventory (buying items)
const shopRoutes: FastifyPluginAsync = async (app) => {
    // GET all items from the shop
    app.get('/shop', async (req, reply) => {
        const { rows } = await app.pg.query('SELECT * FROM shop_items');
        return (rows);
    });

    // POST add new shop item
    app.post<{ Body: { name: string, type: string, price: number, asset_path: string } }>( '/shop', { schema: createShopItem }, async (req, reply) => {
        try {
            const { rows } = await app.pg.query(
                `INSERT INTO shop_items (name, type, price, asset_path)
                 VALUES ($1, $2, $3, $4)
                 RETURNING id, name, type, price, asset_path`,
                 [req.body.name, req.body.type, req.body.price, req.body.asset_path]
            )
            return reply.code(201).send(rows[0]);
        } catch (err: any) {
            if (err.code === '23505')
                return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Item name already used'});
            throw err;
        }
    });

    // POST player buy item from shop
    app.post<{ Params: { id: number }, Body: { itemID: number } }>(
      '/players/:id/inventory', { schema: buyItemSchema }, async (req, reply) => {
        if (!isSelf(req, reply, req.params.id)) return reply;
        try {
            const item = await app.pg.transact(async (client) => {
                const { rows: [item] } = await client.query(
                    'SELECT id, price FROM shop_items WHERE id = $1', [req.body.itemID]);
                if (!item) throw { statusCode: 404, error: '',  message: 'Item not found' };

                const upd = await client.query(
                    'UPDATE players SET money = money - $1 WHERE id = $2 RETURNING money',
                    [item.price, req.params.id]);
                if (upd.rowCount === 0) throw { statusCode: 404, error: '', message: 'Player not found' };

                await client.query(
                    'INSERT INTO players_items (player_id, item_id) VALUES ($1, $2)',
                    [req.params.id, item.id]);

                return { ...item, money_left: upd.rows[0].money };
            });
            return reply.code(201).send(item);
        } catch (err: any) {
            if (err.statusCode === 404)
                return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: err.message });
            if (err.code === '23514') // CHECK (money >= 0)
                return reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: 'Not enough money' });
            if (err.code === '23505') // PK violation
                return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Item already owned' });
            throw err;
        }
    });

    // GET user items/inventory
    app.get<{ Params: { id: number } }>('/players/:id/inventory', { schema: playerParamsSchema }, async (req, reply) => {

        const player = await app.pg.query('SELECT equipped_skin_id FROM players WHERE id = $1', [req.params.id]);
        if (player.rows.length === 0) {
            return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' }));
        }

        const { rows } = await app.pg.query(
            `SELECT si.id, si.name, si.type, si.price, si.asset_path, pi.acquired_at,
                    si.id = $2 AS equipped
             FROM players_items pi
            JOIN shop_items si ON si.id = pi.item_id WHERE pi.player_id = $1
            ORDER BY pi.acquired_at DESC`,
            [req.params.id, player.rows[0].equipped_skin_id]
        );

        return (rows);
    });
};

export default shopRoutes;
