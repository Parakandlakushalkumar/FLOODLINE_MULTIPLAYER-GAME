import type { ServerRoomRecord } from '../shared/game/types';

export interface ReadResult {
  record: ServerRoomRecord;
  version: string; // ETag or revision string for CAS
}

export interface RoomStore {
  readonly kind: 'netlify-blobs' | 'local-file' | 'memory';
  read(roomCode: string): Promise<ReadResult | null>;
  createIfAbsent(roomCode: string, record: ServerRoomRecord): Promise<{ created: boolean; version?: string }>;
  compareAndSwap(
    roomCode: string,
    record: ServerRoomRecord,
    expectedVersion: string,
  ): Promise<{ swapped: boolean; version?: string }>;
  delete(roomCode: string): Promise<void>;
}

export function roomStorageKey(roomCode: string): string {
  return `room:${roomCode.toUpperCase()}`;
}
