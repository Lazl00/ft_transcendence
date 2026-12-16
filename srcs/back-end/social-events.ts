import type { ServerResponse } from "node:http";

const listeners = new Map<number, Set<ServerResponse>>();

export function addSocialEventListener(playerId: number, connection: ServerResponse) {
    const wasOnline = (listeners.get(playerId)?.size ?? 0) > 0;

    let playerConnections = listeners.get(playerId);
    if (!playerConnections) {
        playerConnections = new Set();
        listeners.set(playerId, playerConnections);
    }
    playerConnections.add(connection);

    return !wasOnline;
}

export function removeSocialEventListener(playerId: number, connection: ServerResponse) {
    const playerConnections = listeners.get(playerId);
    if (!playerConnections || !playerConnections.delete(connection)) return false;

    if (playerConnections.size > 0) return false;

    listeners.delete(playerId);
    return true;
}

export function publishSocialEvent(playerId: number, payload: unknown) {
    const connections = listeners.get(playerId);
    if (!connections) return;

    const event = `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const connection of connections) {
        if (!connection.write(event)) connection.destroy();
    }
}

export function isPlayerOnline(playerId: number): boolean {
    return (listeners.get(playerId)?.size ?? 0) > 0;
}
