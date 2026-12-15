export interface FriendRequestEvent {
  type: 'friend_request';
  sender_id: number;
  recipient_id: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isFriendRequestEvent(value: unknown): value is FriendRequestEvent {
  return isRecord(value)
    && value.type === 'friend_request'
    && typeof value.sender_id === 'number'
    && typeof value.recipient_id === 'number';
}
