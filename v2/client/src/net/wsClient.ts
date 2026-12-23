import type { ClientMessage, ServerMessage, WorldSnapshot } from '@v2shared/types';

export interface WsCallbacks {
  onWelcome: (info: { roomCode: string; selfId: string; token: string }) => void;
  onSnapshot: (snap: WorldSnapshot) => void;
  onError: (message: string) => void;
  onStatus: (status: 'connecting' | 'connected' | 'disconnected') => void;
}

export class GameWsClient {
  private ws: WebSocket | null = null;
  private callbacks: WsCallbacks;
  private seq = 0;

  constructor(callbacks: WsCallbacks) {
    this.callbacks = callbacks;
  }

  connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    this.callbacks.onStatus('connecting');
    const configured = (import.meta as unknown as { env?: { VITE_WS_URL?: string } }).env?.VITE_WS_URL;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = configured && configured.trim() ? configured.trim() : `${protocol}//${window.location.host}/ws`;

    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.callbacks.onStatus('connected');
        resolve();
      };
      socket.onerror = () => {
        this.callbacks.onStatus('disconnected');
        reject(new Error('Could not connect to the real-time V2 WebSocket server.'));
      };
      socket.onclose = () => {
        this.callbacks.onStatus('disconnected');
      };
      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === 'welcome') {
            this.callbacks.onWelcome({ roomCode: msg.roomCode, selfId: msg.selfId, token: msg.token });
          } else if (msg.type === 'snapshot') {
            this.callbacks.onSnapshot(msg.snapshot);
          } else if (msg.type === 'error') {
            this.callbacks.onError(msg.message);
          }
        } catch {
          // Ignore malformed packet
        }
      };
    });
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  sendInput(input: {
    moveX: number;
    moveZ: number;
    sprint: boolean;
    interact: boolean;
    throttle: number;
    steer: number;
  }): void {
    this.seq += 1;
    this.send({ type: 'input', seq: this.seq, ...input });
  }

  close(): void {
    this.ws?.close();
    this.ws = null;
  }
}
