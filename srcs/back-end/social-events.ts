import type { ServerResponse } from "node:http";

const listeners = new Map<number, Set<ServerResponse>>();

export function addSocialEventListener(playerId: number, connection: ServerResponse) {
    let playerConnections = listeners.get(playerId);
    if (!playerConnections) {
        playerConnections = new Set();
        listeners.set(playerId, playerConnections);
    }
    playerConnections.add(connection);
}

export function removeSocialEventListener(playerId: number, connection: ServerResponse) {
    const playerConnections = listeners.get(playerId);
    playerConnections?.delete(connection);
    if (playerConnections?.size === 0) listeners.delete(playerId);
}

export function publishSocialEvent(playerId: number, payload: unknown) {
    const connections = listeners.get(playerId);
    if (!connections) return;

    const event = `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const connection of connections) {
        if (!connection.write(event)) connection.destroy();
    }
}
