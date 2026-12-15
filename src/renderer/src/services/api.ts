import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000',
  timeout: Number(import.meta.env.VITE_API_TIMEOUT) || 10000
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

let sessionExpiredHandler: (() => void) | undefined
export function setSessionExpiredHandler(handler?: () => void): void {
  sessionExpiredHandler = handler
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && error.config?.url !== '/auth/login') {
      sessionExpiredHandler?.()
    }
    return Promise.reject(error)
  }
)

export const authAPI = {
  login: (credentials: { username: string; password: string }) =>
    api.post('/auth/login', credentials)
}

export interface RoomSettings {
  name: string
  description: string
  coderpadUrl: string | null
  coderpadExpiresAt: string | null
  systemDesignUrl: string | null
}

export interface RoomData extends Partial<RoomSettings> {
  id: string
  roomCode?: string
  status?: string
  updatedAt?: string
  createdAt?: string
  members?: Array<{ role: string; user: { id: string } }>
}

export const roomsAPI = {
  getMyRooms: (signal: AbortSignal) =>
    api.get<RoomData[]>('/rooms/my-rooms', { signal, headers: { 'Cache-Control': 'no-cache' } }),
  updateRoom: (id: string, changes: Partial<RoomSettings>) =>
    api.patch<RoomData>(`/rooms/${encodeURIComponent(id)}`, changes)
}
