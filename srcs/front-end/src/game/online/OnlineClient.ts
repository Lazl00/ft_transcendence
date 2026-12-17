import type { ClientMessage, OpponentInfo, ServerMessage } from './protocol';
 
type EndMessage = Extract<ServerMessage, { type: 'end' }>;
 
// Thin typed wrapper around the WebSocket. One instance lives for the whole lobby
// (several matches in a row reuse the same connection).
export default class OnlineClient
{
    private socket: WebSocket | null = null;
    private readonly messageListeners = new Set<(msg: ServerMessage) => void>();
    private readonly closeListeners = new Set<() => void>();
 
    // The last `end` message of the current match. The scene is created a few hundred ms after
    // `match_found`: if the match ends in between (opponent left), the scene reads it from here.
    goAt: number | null = null;
    lastEnd: EndMessage | null = null;
 
    // The opponents (1 or 2) of the current match, same reason: the scene is created after `match_found`.
    opponents: OpponentInfo[] = [];
 
    get isOpen(): boolean
    {
        return this.socket?.readyState === WebSocket.OPEN;
    }
 
    
    connect(): Promise<void>
    {
        if (this.socket?.readyState === WebSocket.OPEN)
        {
            return Promise.resolve();
        }
 
        if (this.socket?.readyState === WebSocket.CONNECTING)
        {
            return new Promise((resolve, reject) =>
            {
                const socket = this.socket!;
 
                socket.addEventListener('open', () => resolve(), { once: true });
                socket.addEventListener('error', () =>
                    reject(new Error('Could not reach the game server.')),
                    { once: true }
                );
            });
        }
 
        const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
        const socket = new WebSocket(`${scheme}://${location.host}/api/online`);
 
        this.socket = socket;
 
        return new Promise((resolve, reject) =>
        {
            socket.onopen = () => resolve();
 
            socket.onerror = () =>
                reject(new Error('Could not reach the game server.'));
 
            socket.onmessage = (event) => this.receive(event.data);
 
            socket.onclose = () =>
            {
                if (this.socket === socket)
                {
                    this.socket = null;
                }
 
                this.closeListeners.forEach((listener) => listener());
            };
        });
    }
 
 
    send(msg: ClientMessage)
    {
        if (!this.isOpen)
        {
            console.warn(
                '[ONLINE] Message not sent:',
                msg.type,
                'Socket state:',
                this.socket?.readyState
            );
            return;
        }
 
        console.log('[ONLINE] Sending:', msg.type);
        this.socket!.send(JSON.stringify(msg));
    }
 
    // Both return an unsubscribe function
    onMessage(listener: (msg: ServerMessage) => void): () => void
    {
        this.messageListeners.add(listener);
        return () => this.messageListeners.delete(listener);
    }
 
    onClose(listener: () => void): () => void
    {
        this.closeListeners.add(listener);
        return () => this.closeListeners.delete(listener);
    }
 
    close()
    {
        this.socket?.close();
        this.socket = null;
    }
 
    private receive(data: unknown)
    {
        let parsed: unknown;
        try
        {
            parsed = JSON.parse(String(data));
        }
        catch
        {
            return;
        }
        if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { type?: unknown }).type !== 'string')
        {
            return;
        }
 
        const msg = parsed as ServerMessage;
 
        if (msg.type === 'match_found')
        {
            this.lastEnd = null;
            this.goAt = null;
            this.opponents = msg.opponents;
        }
        else if (msg.type === 'countdown')
        {
            this.goAt = performance.now() + msg.ms;
        }
        else if (msg.type === 'end')
        {
            this.lastEnd = msg;
        }
 
        this.messageListeners.forEach((listener) => listener(msg));
    }
}
 