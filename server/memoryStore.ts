import crypto from 'node:crypto';
import type { ServerRoomRecord } from '../shared/game/types';
import { roomStorageKey, type ReadResult, type RoomStore } from './storage';

function cloneRecord(rec: ServerRoomRecord): ServerRoomRecord {
  return JSON.parse(JSON.stringify(rec)) as ServerRoomRecord;
}

export interface MemoryStoreOptions {
  /**
   * Optional fault hook used by concurrency tests to simulate CAS contention or transient write failures.
   */
  beforeWrite?: (op: 'create' | 'cas', key: string, attempt: number) => void;
}

export class MemoryRoomStore implements RoomStore {
  readonly kind = 'memory' as const;
  private readonly entries = new Map<string, { record: ServerRoomRecord; version: string }>();
  private writeCounter = 0;
  private readonly options: MemoryStoreOptions;

  constructor(options: MemoryStoreOptions = {}) {
    this.options = options;
  }

  async read(roomCode: string): Promise<ReadResult | null> {
    const key = roomStorageKey(roomCode);
    const entry = this.entries.get(key);
    if (!entry) return null;
    return { record: cloneRecord(entry.record), version: entry.version };
  }

  async createIfAbsent(roomCode: string, record: ServerRoomRecord): Promise<{ created: boolean; version?: string }> {
    const key = roomStorageKey(roomCode);
    this.options.beforeWrite?.('create', key, ++this.writeCounter);
    if (this.entries.has(key)) {
      return { created: false };
    }
    const version = crypto.randomUUID();
    this.entries.set(key, { record: cloneRecord(record), version });
    return { created: true, version };
  }

  async compareAndSwap(
    roomCode: string,
    record: ServerRoomRecord,
    expectedVersion: string,
  ): Promise<{ swapped: boolean; version?: string }> {
    const key = roomStorageKey(roomCode);
    this.options.beforeWrite?.('cas', key, ++this.writeCounter);
    const current = this.entries.get(key);
    if (!current || current.version !== expectedVersion) {
      return { swapped: false };
    }
    const version = crypto.randomUUID();
    this.entries.set(key, { record: cloneRecord(record), version });
    return { swapped: true, version };
  }

  async delete(roomCode: string): Promise<void> {
    this.entries.delete(roomStorageKey(roomCode));
  }
}
