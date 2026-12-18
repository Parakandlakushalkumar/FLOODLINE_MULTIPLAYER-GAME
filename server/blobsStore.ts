import { getStore } from '@netlify/blobs';
import type { ServerRoomRecord } from '../shared/game/types';
import { roomStorageKey, type ReadResult, type RoomStore } from './storage';

const STORE_NAME = 'floodline-rooms';

export class NetlifyBlobsRoomStore implements RoomStore {
  readonly kind = 'netlify-blobs' as const;

  private store() {
    // Strong consistency ensures immediate read-after-write visibility across serverless invocations.
    return getStore({ name: STORE_NAME, consistency: 'strong' });
  }

  async read(roomCode: string): Promise<ReadResult | null> {
    const key = roomStorageKey(roomCode);
    const result = await this.store().getWithMetadata(key, { type: 'json' });
    if (!result || result.data === null || result.data === undefined) {
      return null;
    }
    if (!result.etag) {
      throw new Error('Netlify Blobs read did not return an ETag for conditional writes.');
    }
    return {
      record: result.data as ServerRoomRecord,
      version: result.etag,
    };
  }

  async createIfAbsent(roomCode: string, record: ServerRoomRecord): Promise<{ created: boolean; version?: string }> {
    const key = roomStorageKey(roomCode);
    const res = await this.store().setJSON(key, record, { onlyIfNew: true });
    return {
      created: res.modified,
      version: res.modified ? res.etag : undefined,
    };
  }

  async compareAndSwap(
    roomCode: string,
    record: ServerRoomRecord,
    expectedVersion: string,
  ): Promise<{ swapped: boolean; version?: string }> {
    const key = roomStorageKey(roomCode);
    const res = await this.store().setJSON(key, record, { onlyIfMatch: expectedVersion });
    return {
      swapped: res.modified,
      version: res.modified ? res.etag : undefined,
    };
  }

  async delete(roomCode: string): Promise<void> {
    const key = roomStorageKey(roomCode);
    await this.store().delete(key);
  }
}
