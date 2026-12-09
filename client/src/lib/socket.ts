import { io, type Socket } from "socket.io-client";
import { API_URL, getToken, setToken } from "./api";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(API_URL || undefined, { auth: { token: getToken() }, transports: ["websocket", "polling"], reconnectionDelayMax: 4000 });
    // Expired guest token or deleted account: start a fresh session.
    socket.on("connect_error", (err) => {
      if (err.message !== "auth") return; // network trouble: socket.io retries by itself
      if (!getToken()) { socket?.disconnect(); return; } // no session yet: pages create one when needed
      setToken(null);
      localStorage.removeItem("rookery.user");
      location.reload();
    });
  }
  return socket;
}

export function resetSocket() {
  socket?.disconnect();
  socket = null;
}

export function emitAck<T = any>(event: string, payload: unknown, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    getSocket().timeout(timeoutMs).emit(event, payload, (err: unknown, res: T) => (err ? reject(new Error("The server didn't answer")) : resolve(res)));
  });
}
