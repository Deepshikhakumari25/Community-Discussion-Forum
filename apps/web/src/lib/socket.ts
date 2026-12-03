'use client';

import { io, Socket } from 'socket.io-client';

let connection: Socket | null = null;
let connectionToken: string | null = null;

export function getSocket(token: string) {
  if (connection && connectionToken === token) return connection;
  connection?.disconnect();
  connectionToken = token;
  connection = io(process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4100', {
    auth: (callback) => {
      callback({ token: window.sessionStorage.getItem('gather_access_token') ?? token });
    },
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelayMax: 5000,
  });
  return connection;
}

export function disconnectSocket() {
  connection?.disconnect();
  connection = null;
  connectionToken = null;
}
