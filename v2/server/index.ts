import crypto from 'node:crypto';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { ROLE_IDS, SERVER_TICK_HZ, SNAPSHOT_HZ } from '../shared/constants';
import type { ClientMessage, ServerMessage } from '../shared/types';
import { GameRoom } from './room';

const PORT = Number(process.env.PORT ?? 4100);
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const roleSchema = z.enum(ROLE_IDS);
const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('createRoom'), nickname: z.string().min(1).max(20), role: roleSchema }),
  z.object({ type: z.literal('joinRoom'), roomCode: z.string().min(4).max(8), nickname: z.string().min(1).max(20), role: roleSchema }),
  z.object({ type: z.literal('rejoin'), roomCode: z.string().min(4).max(8), token: z.string().min(10).max(120) }),
  z.object({ type: z.literal('setRole'), role: roleSchema }),
  z.object({ type: z.literal('startGame') }),
  z.object({ type: z.literal('restartGame') }),
  z.object({ type: z.literal('vehicleToggle') }),
  z.object({ type: z.literal('dropCrate') }),
  z.object({
    type: z.literal('input'),
    seq: z.number().int().nonnegative(),
    moveX: z.number().min(-2).max(2),
    moveZ: z.number().min(-2).max(2),
    sprint: z.boolean(),
    interact: z.boolean(),
    throttle: z.number().min(-2).max(2),
    steer: z.number().min(-2).max(2),
  }),
]);

function generateCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CODE_ALPHABET[(bytes[i] ?? 0) % ROOM_CODE_ALPHABET.length];
  }
  return out;
}

const rooms = new Map<string, GameRoom>();
const socketsByRoom = new Map<string, Set<WebSocket>>();
const socketMeta = new WeakMap<WebSocket, { roomCode: string; playerId: string }>();

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'floodline-v2-ws', rooms: rooms.size }));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let parsedJson: unknown;
    try {
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      if (text.length > 2048) {
        send(ws, { type: 'error', message: 'Packet too large.' });
        return;
      }
      parsedJson = JSON.parse(text);
    } catch {
      send(ws, { type: 'error', message: 'Malformed JSON.' });
      return;
    }

    const parsed = clientMessageSchema.safeParse(parsedJson);
    if (!parsed.success) {
      send(ws, { type: 'error', message: 'Invalid command payload.' });
      return;
    }

    const msg = parsed.data as ClientMessage;
    const now = Date.now();

    if (msg.type === 'createRoom') {
      let code = generateCode();
      while (rooms.has(code)) code = generateCode();
      const room = new GameRoom(code);
      const joined = room.addPlayer(msg.nickname, msg.role);
      if ('error' in joined) {
        send(ws, { type: 'error', message: joined.error });
        return;
      }
      rooms.set(code, room);
      const set = new Set<WebSocket>([ws]);
      socketsByRoom.set(code, set);
      socketMeta.set(ws, { roomCode: code, playerId: joined.playerId });
      send(ws, { type: 'welcome', roomCode: code, selfId: joined.playerId, token: joined.token });
      send(ws, { type: 'snapshot', snapshot: room.getSnapshot(now) });
      return;
    }

    if (msg.type === 'joinRoom') {
      const code = msg.roomCode.toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) {
        send(ws, { type: 'error', message: `Room ${code} was not found.` });
        return;
      }
      const joined = room.addPlayer(msg.nickname, msg.role);
      if ('error' in joined) {
        send(ws, { type: 'error', message: joined.error });
        return;
      }
      socketsByRoom.get(code)?.add(ws);
      socketMeta.set(ws, { roomCode: code, playerId: joined.playerId });
      send(ws, { type: 'welcome', roomCode: code, selfId: joined.playerId, token: joined.token });
      send(ws, { type: 'snapshot', snapshot: room.getSnapshot(now) });
      return;
    }

    if (msg.type === 'rejoin') {
      const code = msg.roomCode.toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) {
        send(ws, { type: 'error', message: `Room ${code} expired or not found.` });
        return;
      }
      const playerId = room.rejoinPlayer(msg.token);
      if (!playerId) {
        send(ws, { type: 'error', message: 'Invalid session token.' });
        return;
      }
      socketsByRoom.get(code)?.add(ws);
      socketMeta.set(ws, { roomCode: code, playerId });
      send(ws, { type: 'welcome', roomCode: code, selfId: playerId, token: msg.token });
      send(ws, { type: 'snapshot', snapshot: room.getSnapshot(now) });
      return;
    }

    const meta = socketMeta.get(ws);
    if (!meta) {
      send(ws, { type: 'error', message: 'Join or create a room first.' });
      return;
    }
    const room = rooms.get(meta.roomCode);
    if (!room) return;

    switch (msg.type) {
      case 'setRole':
        room.setRole(meta.playerId, msg.role);
        break;
      case 'startGame':
        room.startGame(now);
        break;
      case 'restartGame':
        room.restartGame(now);
        break;
      case 'vehicleToggle':
        room.toggleVehicle(meta.playerId, now);
        break;
      case 'dropCrate':
        room.dropCrate(meta.playerId, now);
        break;
      case 'input':
        room.applyInput(meta.playerId, msg);
        break;
    }
  });

  ws.on('close', () => {
    const meta = socketMeta.get(ws);
    if (!meta) return;
    socketsByRoom.get(meta.roomCode)?.delete(ws);
    const room = rooms.get(meta.roomCode);
    if (room) room.markDisconnected(meta.playerId);
  });
});

// Fixed 20Hz authoritative simulation tick
const simDt = 1 / SERVER_TICK_HZ;
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    room.step(simDt, now);
  }
}, 1000 / SERVER_TICK_HZ);

// Compact 15Hz snapshot broadcast
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const clients = socketsByRoom.get(code);
    if (!clients || clients.size === 0) continue;
    const snap = room.getSnapshot(now);
    const payload = JSON.stringify({ type: 'snapshot', snapshot: snap } satisfies ServerMessage);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }
}, 1000 / SNAPSHOT_HZ);

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[FLOODLINE V2 WS] Authoritative 20Hz server listening on ws://127.0.0.1:${PORT}/ws`);
});
