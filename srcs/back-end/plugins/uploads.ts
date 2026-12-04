import { FastifyInstance } from "fastify";
import fastifyMultipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import path from "node:path";

// Avatars: defaults ship with the image, uploads live in a docker volume
// Files in AVATAR_DIR are served at /avatars/..., the same path stored in players.avatar_path
export const AVATAR_DIR = path.join(process.cwd(), 'avatars');
export const UPLOAD_DIR = path.join(AVATAR_DIR, 'uploads');
export const UPLOAD_URL_PREFIX = '/avatars/uploads/';
export const AVATAR_MAX_SIZE = 2 * 1024 * 1024; // 2 MB

// Registered directly on the root instance (not wrapped in a plugin)
// so req.file() is available in every route module
export const registerUploads = (app: FastifyInstance) => {
    // Multipart is only used for avatar uploads: 1 file, 2 MB max
    app.register(fastifyMultipart, {
        limits: { fileSize: AVATAR_MAX_SIZE, files: 1 },
    });

    app.register(fastifyStatic, {
        root: AVATAR_DIR,
        prefix: '/avatars/',
    });
};
