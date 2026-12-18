import type { IncomingMessage, ServerResponse } from 'node:http';
import { LocalFileRoomStore } from './localFileStore';
import { createGameService } from './service';

const store = new LocalFileRoomStore();
const handleGameRequest = createGameService({ store });

async function readNodeBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export async function handleNodeRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const protocol = 'http';
  const host = req.headers.host ?? '127.0.0.1:5173';
  const url = `${protocol}://${host}${req.url ?? '/.netlify/functions/game'}`;
  const method = req.method ?? 'GET';

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }

  const init: RequestInit = { method, headers };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = await readNodeBody(req);
  }

  const webReq = new Request(url, init);
  const webRes = await handleGameRequest(webReq);

  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const text = await webRes.text();
  res.end(text);
}
