'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { api, getAccessToken } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface Room {
  id: string;
  name: string;
  type: 'CHANNEL' | 'DM';
  members: { joinedAt: string }[];
  _count: { members: number };
}
interface Message {
  id: string;
  body: string;
  createdAt: string;
  sender: { id: string; username: string; displayName: string };
}
type Ack<T> = (result: { ok: true; data: T } | { ok: false; error: string }) => void;

export default function ChatPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [message, setMessage] = useState('');
  const [username, setUsername] = useState('');
  const [typing, setTyping] = useState('');
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<ReturnType<typeof getSocket> | null>(null);
  const activeRoomRef = useRef<Room | null>(null);

  const chooseRoom = useCallback((room: Room) => {
    const socket = socketRef.current;
    if (!socket) {
      setError('Sign in to use community chat.');
      return;
    }
    setError('');
    if (activeRoomRef.current && activeRoomRef.current.id !== room.id) {
      socket.emit('room:leave', activeRoomRef.current.id, () => undefined);
    }
    socket.emit('room:join', room.id, (joined: { ok: boolean; error?: string }) => {
      if (!joined.ok) {
        setError(joined.error ?? 'Unable to join room');
        return;
      }
      activeRoomRef.current = room;
      setActiveRoom(room);
      setMessages([]);
      setTyping('');
      socket.emit('room:history', { roomId: room.id }, (result: { ok: boolean; data?: Message[]; error?: string }) => {
        if (result.ok && result.data) setMessages(result.data);
        else setError(result.error ?? 'Unable to load message history');
      });
    });
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setError('Log in to join community chat.');
      return;
    }
    const socket = getSocket(token);
    socketRef.current = socket;
    const onConnect = () => setOnline(true);
    const onDisconnect = () => setOnline(false);
    const onConnectError = (cause: Error) => {
      setError(cause.message || 'Chat connection failed');
      void api('/users/me').catch((refreshError: Error) => setError(refreshError.message));
    };
    const onMessage = (incoming: Message) => {
      if (incoming && incoming.id) setMessages((current) => current.some((item) => item.id === incoming.id) ? current : [...current, incoming]);
    };
    const onTyping = (update: { userId: string; username: string; active: boolean }) => {
      setTyping(update.active ? `${update.username} is typing…` : '');
    };
    const onPresenceSnapshot = (users: { userId: string; username: string }[]) => {
      setOnlineUsers(users.map((member) => member.username));
    };
    const onPresence = (update: { userId: string; username: string; online: boolean }) => {
      setOnlineUsers((current) => update.online
        ? [...new Set([...current, update.username])]
        : current.filter((name) => name !== update.username));
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('message', onMessage);
    socket.on('typing', onTyping);
    socket.on('presence:snapshot', onPresenceSnapshot);
    socket.on('presence', onPresence);
    socket.connect();
    api<Room[]>('/rooms')
      .then((items) => {
        setRooms(items);
        const requested = new URLSearchParams(window.location.search).get('room');
        const first = items.find((item) => item.id === requested) ?? items.find((item) => item.members.length > 0) ?? items[0];
        if (first) chooseRoom(first);
      })
      .catch((cause: Error) => setError(cause.message));
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('message', onMessage);
      socket.off('typing', onTyping);
      socket.off('presence:snapshot', onPresenceSnapshot);
      socket.off('presence', onPresence);
      if (activeRoomRef.current) socket.emit('room:leave', activeRoomRef.current.id, () => undefined);
      activeRoomRef.current = null;
      socketRef.current = null;
    };
  }, [chooseRoom]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function sendMessage(event: FormEvent) {
    event.preventDefault();
    const content = message.trim();
    if (!content || !activeRoom || !socketRef.current) return;
    setBusy(true);
    socketRef.current.emit('message:send', { roomId: activeRoom.id, body: content }, (result: { ok: boolean; error?: string }) => {
      setBusy(false);
      if (!result.ok) setError(result.error ?? 'Unable to send message');
      else {
        setMessage('');
        socketRef.current?.emit('typing:set', { roomId: activeRoom.id, active: false });
      }
    });
  }

  async function startDirect(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const room = await api<Room>('/rooms/direct', {
        method: 'POST',
        body: JSON.stringify({ username }),
      });
      setRooms((current) => [room, ...current.filter((item) => item.id !== room.id)]);
      setUsername('');
      chooseRoom(room);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to start a conversation');
    }
  }

  return (
    <main className="shell py-8">
      <div className="mb-6 flex items-end justify-between"><div><p className="text-sm font-bold uppercase tracking-[.15em] text-forest">Community spaces</p><h1 className="mt-2 text-4xl font-black tracking-tight">Chat</h1></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${online ? 'bg-[#eaf5e9] text-forest' : 'bg-[#f3eee7] text-muted'}`}>{online ? '● Connected' : '○ Connecting'}</span></div>
      <div className="panel grid min-h-[620px] overflow-hidden md:grid-cols-[270px_1fr]">
        <aside className="border-b border-[#e6ebe6] bg-[#fbfcfa] p-4 md:border-b-0 md:border-r">
          <form onSubmit={startDirect} className="mb-5">
            <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-muted">New direct message</label>
            <div className="flex gap-2"><input className="field min-w-0 px-3 text-sm" placeholder="Username" value={username} onChange={(event) => setUsername(event.target.value)} /><button className="rounded-xl bg-forest px-3 font-bold text-white" aria-label="Start direct message">+</button></div>
          </form>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Your spaces</p>
          <div className="flex gap-2 overflow-auto md:block md:space-y-1">
            {rooms.map((room) => <button key={room.id} onClick={() => chooseRoom(room)} className={`w-full rounded-xl px-3 py-3 text-left text-sm ${activeRoom?.id === room.id ? 'bg-[#eaf3e9] font-bold text-forest' : 'text-muted hover:bg-white'}`}><span className="mr-2">{room.type === 'CHANNEL' ? '#' : '◉'}</span>{room.name}<span className="float-right text-xs">{room._count.members}</span></button>)}
            {rooms.length === 0 && <p className="py-3 text-sm text-muted">No rooms available.</p>}
          </div>
        </aside>
        <section className="flex min-h-[560px] flex-col">
          <div className="flex items-center justify-between border-b border-[#e6ebe6] px-5 py-4"><div><p className="font-bold">{activeRoom ? `${activeRoom.type === 'CHANNEL' ? '#' : '◉'} ${activeRoom.name}` : 'Choose a conversation'}</p><p className="mt-1 text-xs text-muted">{activeRoom?._count.members ?? 0} members · {onlineUsers.length} online{onlineUsers.length ? ` · ${onlineUsers.slice(0, 3).join(', ')}` : ''}</p></div><span className="text-xs text-muted">Messages are saved</span></div>
          <div className="flex-1 space-y-4 overflow-auto bg-[#fbfcfa] p-5">
            {!activeRoom && <p className="py-16 text-center text-sm text-muted">Join a public channel or start a direct message.</p>}
            {activeRoom && messages.length === 0 && <p className="py-16 text-center text-sm text-muted">Say hello and start the conversation.</p>}
            {messages.map((item) => <article key={item.id} className="max-w-[85%]"><p className="mb-1 text-xs font-bold text-forest">{item.sender.displayName} <span className="font-normal text-muted">@{item.sender.username} · {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></p><p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-sm leading-6 shadow-sm">{item.body}</p></article>)}
            {typing && <p className="text-xs italic text-muted">{typing}</p>}
            <div ref={bottomRef} />
          </div>
          {error && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <form onSubmit={sendMessage} className="flex gap-2 border-t border-[#e6ebe6] p-4">
            <input className="field" placeholder={activeRoom ? 'Write a message…' : 'Select a room to chat'} value={message} disabled={!activeRoom || !online} maxLength={4000} onChange={(event) => { setMessage(event.target.value); if (activeRoom) socketRef.current?.emit('typing:set', { roomId: activeRoom.id, active: Boolean(event.target.value) }); }} />
            <button disabled={!activeRoom || !online || busy || !message.trim()} className="button-primary">{busy ? '…' : 'Send'}</button>
          </form>
        </section>
      </div>
    </main>
  );
}
