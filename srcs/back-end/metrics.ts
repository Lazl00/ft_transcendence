import client from 'prom-client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

const register = new client.Registry();
client.collectDefaultMetrics({ register });

export const httpRequestsTotal = new client.Counter({
	name: 'http_requests_total',
	help: 'Nombre total de requêtes HTTP',
	labelNames: ['method', 'route', 'status'],
	registers: [register],
});

export const httpRequestDuration = new client.Histogram({
	name: 'http_request_duration_seconds',
	help: 'Durée des requêtes HTTP en secondes',
	labelNames: ['method', 'route', 'status'],
	registers: [register],
});

const startSymbol = Symbol('metricsStart');

export function registerMetrics(app: FastifyInstance): void {
	app.addHook('onRequest', async (request: FastifyRequest & { [startSymbol]?: bigint }) => {
		request[startSymbol] = process.hrtime.bigint();
	});

	app.addHook(
		'onResponse',
		async (request: FastifyRequest & { [startSymbol]?: bigint }, reply: FastifyReply) => {
			if (request.url === '/metrics') {
				return;
			}
			const route = request.routeOptions?.url ?? request.url.split('?')[0] ?? 'unknown';
			const labels = {
				method: request.method,
				route,
				status: String(reply.statusCode),
			};
			httpRequestsTotal.inc(labels);

			const start = request[startSymbol];
			if (start !== undefined) {
				const durationSeconds = Number(process.hrtime.bigint() - start) / 1e9;
				httpRequestDuration.observe(labels, durationSeconds);
			}
		},
	);

	app.get('/metrics', async (_request, reply) => {
		reply.header('Content-Type', register.contentType);
		return register.metrics();
	});
}

export default register;