import { io } from 'socket.io-client';
import { getCurrentConfig } from '../config';

export function watchRoomUpdates(onUpdate: (data: { roomId: string; onlineCount: number }) => void) {
  const token = localStorage.getItem('token');
  const socket = io(getCurrentConfig().api.baseURL, {
    transports: ['websocket', 'polling'],
    auth: token ? { token } : undefined,
    extraHeaders: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  socket.on('room-updated', onUpdate);
  return () => { socket.disconnect(); };
}
