import { FastifyInstance } from "fastify";
import fastifyPostgres from "@fastify/postgres";

// The string used to connect to our PostgreSQL database
const connectionString = `postgres://${process.env.DB_USER}:${process.env.DB_PASSWORD}@database:5432/${process.env.DB_NAME}`;

// Registered directly on the root instance (not wrapped in a plugin)
// so app.pg is visible to every route module
export const registerDb = (app: FastifyInstance) => {
    app.register(fastifyPostgres, {connectionString: connectionString});
};
