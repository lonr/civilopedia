import { createServer } from 'node:http';
import { paths } from '../build/target.ts';
import { previewResponse } from './preview-response.ts';

const [option, release, ...extra] = process.argv.slice(2);
if (option !== undefined && (option !== '--partitions' || !release || extra.length || paths.target !== 'all'))
  throw new Error('Usage: pnpm preview [--partitions <combined Worker release directory>]');
const serve = await previewResponse(paths.client, release);
const server = createServer(async (request, response) => {
  try {
    const result = await serve(new URL('http://localhost' + request.url));
    response.writeHead(result.status, result.headers).end(request.method === 'HEAD' ? undefined : result.body);
  } catch (error) {
    console.error(error);
    response.writeHead(500).end();
  }
});
const port = Number(process.env.PORT ?? 4421);
server.listen(port, '127.0.0.1', () => console.log(`Civilopedia preview: http://127.0.0.1:${port} (${release ?? paths.client})`));
