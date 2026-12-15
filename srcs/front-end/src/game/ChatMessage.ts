export interface ChatMessage {
  id: string | number;
  sender_id: number;
  recipient_id: number;
  body: string;
  sent_at: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isChatMessage(value: unknown): value is ChatMessage {
  return isRecord(value)
    && (typeof value.id === 'string' || typeof value.id === 'number')
    && typeof value.sender_id === 'number'
    && typeof value.recipient_id === 'number'
    && typeof value.body === 'string'
    && typeof value.sent_at === 'string';
}
