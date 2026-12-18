import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ServerRoomRecord } from '../shared/game/types';
import { roomStorageKey, type ReadResult, type RoomStore } from './storage';

interface StoredEnvelope {
  version: string;
  record: ServerRoomRecord;
}

const DEFAULT_DIR = path.resolve(process.cwd(), '.local-store');

// Simple in-process mutex chain keyed by file path to serialize concurrent writes within one dev server
const locks = new Map<string, Promise<void>>();

async function withFileLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  locks.set(key, prev.then(() => current));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === current) {
      locks.delete(key);
    }
  }
}

export class LocalFileRoomStore implements RoomStore {
  readonly kind = 'local-file' as const;
  private readonly dir: string;

  constructor(dir = DEFAULT_DIR) {
    this.dir = dir;
  }

  private filePath(roomCode: string): string {
    const safe = roomStorageKey(roomCode).replace(/[^A-Z0-9_-]/gi, '_');
    return path.join(this.dir, `${safe}.json`);
  }

  private async ensureDir(): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
  }

  async read(roomCode: string): Promise<ReadResult | null> {
    const file = this.filePath(roomCode);
    try {
      const raw = await fs.readFile(file, 'utf8');
      const parsed = JSON.parse(raw) as StoredEnvelope;
      if (!parsed || typeof parsed.version !== 'string' || !parsed.record) return null;
      return { record: parsed.record, version: parsed.version };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  async createIfAbsent(roomCode: string, record: ServerRoomRecord): Promise<{ created: boolean; version?: string }> {
    const file = this.filePath(roomCode);
    return withFileLock(file, async () => {
      await this.ensureDir();
      try {
        await fs.access(file);
        return { created: false };
      } catch {
        // File does not exist; write atomically
      }
      const version = crypto.randomUUID();
      const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      const env: StoredEnvelope = { version, record };
      await fs.writeFile(tmp, JSON.stringify(env), 'utf8');
      await fs.rename(tmp, file);
      return { created: true, version };
    });
  }

  async compareAndSwap(
    roomCode: string,
    record: ServerRoomRecord,
    expectedVersion: string,
  ): Promise<{ swapped: boolean; version?: string }> {
    const file = this.filePath(roomCode);
    return withFileLock(file, async () => {
      await this.ensureDir();
      let current: StoredEnvelope | null = null;
      try {
        const raw = await fs.readFile(file, 'utf8');
        current = JSON.parse(raw) as StoredEnvelope;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { swapped: false };
        throw err;
      }
      if (!current || current.version !== expectedVersion) {
        return { swapped: false };
      }
      const version = crypto.randomUUID();
      const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      const env: StoredEnvelope = { version, record };
      await fs.writeFile(tmp, JSON.stringify(env), 'utf8');
      await fs.rename(tmp, file);
      return { swapped: true, version };
    });
  }

  async delete(roomCode: string): Promise<void> {
    const file = this.filePath(roomCode);
    return withFileLock(file, async () => {
      try {
        await fs.unlink(file);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
    });
  }
}
