import type { Context } from '@netlify/functions';
import { NetlifyBlobsRoomStore } from '../../server/blobsStore';
import { createGameService } from '../../server/service';

// Note: Intentionally NO config.path export so Netlify exposes this endpoint
// directly at /.netlify/functions/game as required by the specification.
export default async (req: Request, _context: Context): Promise<Response> => {
  const store = new NetlifyBlobsRoomStore();
  const handleGameRequest = createGameService({ store });
  return handleGameRequest(req);
};
