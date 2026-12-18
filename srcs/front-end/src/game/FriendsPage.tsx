import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiFetch } from '../api';
import { isChatMessage, type ChatMessage } from './ChatMessage';
import type { PlayerSession } from './PlayerSession';

interface Friend {
  id: number;
  username: string;
  level: number;
  avatar_path: string;
  invite_status: 'pending' | 'accepted';
  sent_by_me: boolean;
  is_online: boolean;
}

interface PlayerResult {
  id: number;
  username: string;
  level: number;
  avatar_path: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFriend(value: unknown): value is Friend {
  return isRecord(value)
    && typeof value.id === 'number'
    && typeof value.username === 'string'
    && typeof value.level === 'number'
    && typeof value.avatar_path === 'string'
    && (value.invite_status === 'pending' || value.invite_status === 'accepted')
    && typeof value.sent_by_me === 'boolean'
    && typeof value.is_online === 'boolean';
}

function isPlayerResult(value: unknown): value is PlayerResult {
  return isRecord(value)
    && typeof value.id === 'number'
    && typeof value.username === 'string'
    && typeof value.level === 'number'
    && typeof value.avatar_path === 'string';
}

async function getErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.message === 'string') return body.message;
  } catch {
    // Use the fallback for non-JSON responses.
  }
  return fallback;
}

interface FriendsPageProps {
  player: PlayerSession;
  incomingMessage: ChatMessage | null;
  unreadCounts: ReadonlyMap<number, number>;
  onMarkConversationRead: (senderId: number) => void;
  friendRequestRefreshKey: number;
  onFriendRequestHandled: () => void;
  presenceRefreshKey: number;
  incomingTyping: { sender_id: number; recipient_id: number; is_typing: boolean } | null;
}

function FriendsPage({
  player,
  incomingMessage,
  unreadCounts,
  onMarkConversationRead,
  friendRequestRefreshKey,
  onFriendRequestHandled,
  presenceRefreshKey,
  incomingTyping,
}: FriendsPageProps) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [isLoadingFriends, setIsLoadingFriends] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedFriend, setSelectedFriend] = useState<Friend | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageText, setMessageText] = useState('');
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [pendingAction, setPendingAction] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [friendRefreshKey, setFriendRefreshKey] = useState(0);
  const selectedFriendRef = useRef<Friend | null>(null);
  const chatMessagesRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingFriendRef = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadFriends() {
      setIsLoadingFriends(true);
      try {
        const response = await apiFetch(`/api/players/${player.id}/friends`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Could not load friends (HTTP ${response.status}).`);
        const result: unknown = await response.json();
        if (!Array.isArray(result) || !result.every(isFriend)) {
          throw new Error('The server returned an unexpected friends list.');
        }
        setFriends(result);
        setSelectedFriend((selected) => selected
          ? result.find((friend) => friend.id === selected.id && friend.invite_status === 'accepted') ?? null
          : null);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load friends.');
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingFriends(false);
      }
    }

    void loadFriends();
    return () => controller.abort();
  }, [player.id, friendRefreshKey, friendRequestRefreshKey, presenceRefreshKey]);

  useEffect(() => {
    selectedFriendRef.current = selectedFriend;
  }, [selectedFriend]);

  const selectedFriendId = selectedFriend?.id;
  useEffect(() => {
    if (selectedFriendId === undefined) return;
    const controller = new AbortController();
    async function loadMessages() {
      setIsLoadingMessages(true);
      setError(null);
      try {
        const response = await apiFetch(`/api/chat/${selectedFriendId}/messages`, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(await getErrorMessage(response, `Could not load chat (HTTP ${response.status}).`));
        }
        const result: unknown = await response.json();
        if (!Array.isArray(result) || !result.every(isChatMessage)) {
          throw new Error('The server returned unexpected chat messages.');
        }
        if (controller.signal.aborted) return;
        setMessages((current) => {
          const loadedIds = new Set(result.map((message) => String(message.id)));
          return [...result, ...current.filter((message) => !loadedIds.has(String(message.id)))];
        });
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load chat.');
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingMessages(false);
      }
    }

    void loadMessages();
    return () => controller.abort();
  }, [player.id, selectedFriendId]);

  useEffect(() => {
    chatMessagesRef.current?.scrollTo({
      top: chatMessagesRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages]);

  useEffect(() => {
    if (!incomingMessage || incomingMessage.recipient_id !== player.id) return;
    const selected = selectedFriendRef.current;
    if (!selected || incomingMessage.sender_id !== selected.id) return;

    setMessages((current) => current.some((message) => String(message.id) === String(incomingMessage.id))
      ? current
      : [...current, incomingMessage]);
    onMarkConversationRead(incomingMessage.sender_id);
  }, [incomingMessage, onMarkConversationRead, player.id]);

  useEffect(() => {
    if (selectedFriend) onMarkConversationRead(selectedFriend.id);
  }, [onMarkConversationRead, selectedFriend]);

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchText.trim();
    if (!query) return;
    setError(null);
    setNotice(null);
    setIsSearching(true);
    try {
      const response = await apiFetch(`/api/players/search?q=${encodeURIComponent(query)}`);
      if (!response.ok) {
        throw new Error(await getErrorMessage(response, `Could not search players (HTTP ${response.status}).`));
      }
      const result: unknown = await response.json();
      if (!Array.isArray(result) || !result.every(isPlayerResult)) {
        throw new Error('The server returned unexpected player results.');
      }
      setSearchResults(result);
      setHasSearched(true);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : 'Could not search players.');
    } finally {
      setIsSearching(false);
    }
  }

  async function sendFriendRequest(friendId: number) {
    setError(null);
    setNotice(null);
    setPendingAction(friendId);
    try {
      const response = await apiFetch(`/api/players/${player.id}/friends`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ friendId }),
      });
      if (!response.ok) {
        throw new Error(await getErrorMessage(response, `Could not send friend request (HTTP ${response.status}).`));
      }
      setSearchResults((current) => current.filter((result) => result.id !== friendId));
      setFriendRefreshKey((key) => key + 1);
      setNotice('Friend request sent.');
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not send friend request.');
    } finally {
      setPendingAction(null);
    }
  }

  async function handleFriendAction(friendId: number, action: 'accept' | 'remove') {
    setError(null);
    setNotice(null);
    setPendingAction(friendId);
    try {
      const response = await apiFetch(`/api/players/${player.id}/friends/${friendId}`, {
        method: action === 'accept' ? 'PATCH' : 'DELETE',
      });
      if (!response.ok) {
        throw new Error(await getErrorMessage(response, `Could not update friend request (HTTP ${response.status}).`));
      }
      if (selectedFriend?.id === friendId && action === 'remove') {
        selectedFriendRef.current = null;
        setSelectedFriend(null);
        setMessages([]);
      }
      if (friends.some((friend) =>
        friend.id === friendId && friend.invite_status === 'pending' && !friend.sent_by_me
      )) {
        onFriendRequestHandled();
      }
      setFriendRefreshKey((key) => key + 1);
      setNotice(action === 'accept' ? 'Friend request accepted.' : 'Friend removed.');
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not update friend request.');
    } finally {
      setPendingAction(null);
    }
  }

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFriend || !messageText.trim()) return;
    setError(null);
    setIsSending(true);
    try {
      const response = await apiFetch(`/api/chat/${selectedFriend.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: messageText }),
      });
      if (!response.ok) {
        throw new Error(await getErrorMessage(response, `Could not send message (HTTP ${response.status}).`));
      }
      const result: unknown = await response.json();
      if (!isChatMessage(result)) throw new Error('The server returned an unexpected message.');
      setMessages((current) => current.some((message) => String(message.id) === String(result.id))
        ? current
        : [...current, result]);
      setMessageText('');
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Could not send message.');
    } finally {
      setIsSending(false);
    }
  }

  async function sendTypingStatus(friendId: number, isTyping: boolean) {
    try {
      const response = await apiFetch(`/api/chat/${friendId}/typing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isTyping }),
      });
    
      if (!response.ok) {
        throw new Error(`Could not update typing status (HTTP ${response.status}).`);
      }
    } catch (typingError) {
      setError(typingError instanceof Error
        ? typingError.message
        : 'Could not update typing status.');
    }
  }

  const acceptedFriends = friends.filter((friend) => friend.invite_status === 'accepted');
  const incomingRequests = friends.filter((friend) => friend.invite_status === 'pending' && !friend.sent_by_me);
  const outgoingRequests = friends.filter((friend) => friend.invite_status === 'pending' && friend.sent_by_me);
  const actionButtonClassName = 'px-[0.7rem] py-[0.55rem] text-white bg-[#319490] border-0 cursor-pointer [font:0.75rem_Arial,sans-serif] enabled:hover:bg-[#3D804D] disabled:opacity-[0.55] disabled:cursor-wait';
  const removeButtonClassName = 'px-[0.55rem] py-[0.35rem] text-white bg-[#6b2e3b] border-0 cursor-pointer [font:0.75rem_Arial,sans-serif] enabled:hover:bg-[#3D804D] disabled:opacity-[0.55] disabled:cursor-wait';
  const rowClassName = 'flex min-h-8 items-center gap-[0.4rem] [font:0.8rem_Arial,sans-serif]';
  const panelClassName = 'min-w-0 border border-[#35415c] bg-[#182033] p-4';
  const groupHeadingClassName = `text-[#8be69a] [font:0.9rem_'Press_Start_2P',monospace]`;

  return (
    <section
      className="w-[min(72rem,96vw)] text-white"
      aria-labelledby="friends-title"
    >
      <h2
        id="friends-title"
        className="mb-5 text-center text-[1.5rem] tracking-[0] uppercase text-white"
      >
        Friends and Chat
      </h2>
      {error && (
        <p
          className="my-2 text-[0.75rem] [font-family:Arial,sans-serif] text-[#ff9a9a]"
          role="alert"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          className="my-2 text-[0.75rem] [font-family:Arial,sans-serif] text-[#8be69a]"
          role="status"
        >
          {notice}
        </p>
      )}
      <div className="grid min-h-[30rem] grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.5fr)] gap-4 max-[700px]:grid-cols-[minmax(0,1fr)]">
        <aside className={`${panelClassName} flex flex-col gap-5`}>
          <form className="grid gap-[0.6rem] [font:0.8rem_Arial,sans-serif]" onSubmit={handleSearch}>
            <label className={groupHeadingClassName} htmlFor="friend-search">Find players</label>
            <div className="flex gap-[0.4rem]">
              <input
                id="friend-search"
                type="search"
                className="min-w-0 flex-1 border border-[#4e5b79] bg-[#0b0d14] p-[0.65rem] text-white"
                maxLength={32}
                value={searchText}
                onChange={(event) => {
                  setSearchText(event.target.value);
                  setHasSearched(false);
                }}
                placeholder="Search username"
              />
              <button
                className={actionButtonClassName}
                type="submit"
                disabled={isSearching || !searchText.trim()}
              >
                {isSearching ? '...' : 'Search'}
              </button>
            </div>
          </form>

          {searchResults.length > 0 && (
            <section className="grid gap-[0.6rem]" aria-label="Search results">
              <h3 className={groupHeadingClassName}>Players</h3>
              {searchResults.map((result) => (
                <div className={rowClassName} key={result.id}>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{result.username}</span>
                  <button
                    className={actionButtonClassName}
                    type="button"
                    disabled={pendingAction === result.id}
                    onClick={() => void sendFriendRequest(result.id)}
                  >
                    {pendingAction === result.id ? '...' : 'Add'}
                  </button>
                </div>
              ))}
            </section>
          )}
          {hasSearched && searchResults.length === 0 && (
            <p className="text-[0.75rem] text-[#c3c6d3] [font-family:Arial,sans-serif]" role="status">
              No players found.
            </p>
          )}

          <section className="grid gap-[0.6rem]" aria-label="Friends">
            <h3 className={groupHeadingClassName}>
              Friends <span className="text-white">{acceptedFriends.length}</span>
            </h3>
            {isLoadingFriends && (
              <p className="text-[0.75rem] text-[#c3c6d3] [font-family:Arial,sans-serif]">
                Loading friends...
              </p>
            )}
            {!isLoadingFriends && acceptedFriends.length === 0 && (
              <p className="text-[0.75rem] text-[#c3c6d3] [font-family:Arial,sans-serif]">
                No friends yet.
              </p>
            )}
            {acceptedFriends.map((friend) => (
              <div
                className={`${rowClassName} border-l-[3px] ${friend.is_online ? 'border-[#3D804D]' : 'border-[#7b7b7c]'}`}
                key={friend.id}
              >
                <button
                  type="button"
                  className={`min-w-0 flex-1 [overflow-wrap:anywhere] px-[0.55rem] py-[0.55rem] text-left text-white border-0 cursor-pointer [font:0.75rem_Arial,sans-serif] hover:enabled:bg-[#3D804D] disabled:opacity-[0.55] disabled:cursor-wait ${selectedFriend?.id === friend.id ? 'bg-[#34415d]' : 'bg-transparent'}`}
                  onClick={() => {
                    if (selectedFriendRef.current?.id !== friend.id) setMessages([]);
                    selectedFriendRef.current = friend;
                    setSelectedFriend(friend);
                  }}
                >
                  {friend.username}
                  {(unreadCounts.get(friend.id) ?? 0) > 0 && (
                    <span
                      className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ef4444] px-1 text-white [font:0.7rem_Arial,sans-serif]"
                      aria-label={`${unreadCounts.get(friend.id)} unread messages`}
                    >
                      {unreadCounts.get(friend.id)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className={removeButtonClassName}
                  disabled={pendingAction === friend.id}
                  aria-label={`Remove ${friend.username}`}
                  onClick={() => void handleFriendAction(friend.id, 'remove')}
                >
                  ×
                </button>
              </div>
            ))}
          </section>

          <section className="grid gap-[0.6rem]" aria-label="Incoming friend requests">
            <h3 className={groupHeadingClassName}>
              Requests <span className="text-white">{incomingRequests.length}</span>
            </h3>
            {incomingRequests.length === 0 && (
              <p className="text-[0.75rem] text-[#c3c6d3] [font-family:Arial,sans-serif]">
                No incoming requests.
              </p>
            )}
            {incomingRequests.map((friend) => (
              <div className={rowClassName} key={friend.id}>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{friend.username}</span>
                <button
                  className={actionButtonClassName}
                  type="button"
                  disabled={pendingAction === friend.id}
                  onClick={() => void handleFriendAction(friend.id, 'accept')}
                >
                  Accept
                </button>
                <button
                  type="button"
                  className={removeButtonClassName}
                  disabled={pendingAction === friend.id}
                  aria-label={`Decline ${friend.username}'s request`}
                  onClick={() => void handleFriendAction(friend.id, 'remove')}
                >
                  ×
                </button>
              </div>
            ))}
          </section>

          {outgoingRequests.length > 0 && (
            <section className="grid gap-[0.6rem]" aria-label="Sent friend requests">
              <h3 className={groupHeadingClassName}>Sent requests</h3>
              {outgoingRequests.map((friend) => (
                <div className={rowClassName} key={friend.id}>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{friend.username}</span>
                  <span className="text-[0.7rem] text-[#c3c6d3]">Pending</span>
                  <button
                    type="button"
                    className={removeButtonClassName}
                    disabled={pendingAction === friend.id}
                    aria-label={`Cancel request to ${friend.username}`}
                    onClick={() => void handleFriendAction(friend.id, 'remove')}
                  >
                    ×
                  </button>
                </div>
              ))}
            </section>
          )}
        </aside>

        <section
          className={`${panelClassName} flex min-h-[30rem] flex-col max-[700px]:min-h-96`}
          aria-label="Direct chat"
        >
          {selectedFriend ? (
            <>
              <header className="flex items-center justify-between gap-4 border-b border-[#35415c] pb-[0.8rem] [font:0.8rem_Arial,sans-serif]">
                <h3 className="[overflow-wrap:anywhere] [font:0.9rem_'Press_Start_2P',monospace]">
                  {selectedFriend.username}
                </h3>
                <span className="text-[0.7rem] text-[#b7bac8]">Level {selectedFriend.level}</span>
              </header>
              <div
                ref={chatMessagesRef}
                className="flex max-h-[26rem] flex-1 flex-col gap-[0.65rem] overflow-y-auto py-4 [font:0.85rem_Arial,sans-serif]"
                aria-live="polite"
              >
                {isLoadingMessages && (
                  <p className="m-auto text-center text-[0.8rem] text-[#c3c6d3] [font:0.8rem_Arial,sans-serif]">
                    Loading messages...
                  </p>
                )}
                {!isLoadingMessages && messages.length === 0 && (
                  <p className="m-auto text-center text-[0.8rem] text-[#c3c6d3] [font:0.8rem_Arial,sans-serif]">
                    No messages yet. Say hello!
                  </p>
                )}
                {messages.map((message) => (
                  <article
                    className={`max-w-[85%] self-start bg-[#29344e] p-[0.65rem_0.8rem] [overflow-wrap:anywhere] ${message.sender_id === player.id ? 'self-end bg-[#344b37]' : ''}`}
                    key={message.id}
                  >
                    <p className="whitespace-pre-wrap">{message.body}</p>
                    <time className="mt-[0.35rem] block text-[0.7rem] text-[#b7bac8]" dateTime={message.sent_at}>
                      {new Date(message.sent_at).toLocaleString()}
                    </time>
                  </article>
                ))}
                {incomingTyping && incomingTyping.sender_id === selectedFriend.id && incomingTyping.is_typing && (
                  <p>{selectedFriend.username} is typing...</p>
                )}
              </div>
              <form
                className="flex gap-2 border-t border-[#35415c] pt-[0.8rem] [font:0.8rem_Arial,sans-serif]"
                onSubmit={handleSendMessage}
              >
                <label
                  className="absolute h-px w-px overflow-hidden whitespace-nowrap [clip-path:inset(50%)] [clip:rect(0,0,0,0)]"
                  htmlFor="chat-message"
                >
                  Message
                </label>
                <input
                  id="chat-message"
                  className="min-w-0 flex-1 border border-[#4e5b79] bg-[#0b0d14] p-[0.65rem] text-white"
                  maxLength={2000}
                  value={messageText}
                  // onChange={(event) => setMessageText(event.target.value)}
                  onChange={(event) => {
                    setMessageText(event.target.value);
                                  
                    if (!selectedFriend) return;
                    const friendId = selectedFriend.id;
                                  
                    if (typingTimeoutRef.current !== null) {
                      clearTimeout(typingTimeoutRef.current);
                    }
                  
                    if (typingFriendRef.current !== friendId) {
                      if (typingFriendRef.current !== null) {
                        void sendTypingStatus(typingFriendRef.current, false);
                      }
                      typingFriendRef.current = friendId;
                      void sendTypingStatus(friendId, true);
                    }
                  
                    typingTimeoutRef.current = setTimeout(() => {
                      typingTimeoutRef.current = null;
                      if (typingFriendRef.current === friendId) {
                        typingFriendRef.current = null;
                        void sendTypingStatus(friendId, false);
                      }
                    }, 1000);
                  }}
                  placeholder="Write a message..."
                  autoComplete="off"
                />
                <button
                  className={actionButtonClassName}
                  type="submit"
                  disabled={isSending || !messageText.trim()}
                >
                  {isSending ? '...' : 'Send'}
                </button>
              </form>
            </>
          ) : (
            <p className="m-auto text-center text-[0.8rem] text-[#c3c6d3] [font:0.8rem_Arial,sans-serif]">
              Choose a friend to open your chat.
            </p>
          )}
        </section>
      </div>
    </section>
  );
}

export default FriendsPage;
