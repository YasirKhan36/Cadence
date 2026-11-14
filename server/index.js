import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 3001);

// The health route checks that Node is running. Database routes go here later.
createServer((request, response) => {
  const isHealthCheck = request.method === 'GET' && request.url === '/api/health';
  response.writeHead(isHealthCheck ? 200 : 404, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(isHealthCheck ? { status: 'ok' } : { error: 'Not found' }));
}).listen(port, '127.0.0.1', () => {
  console.log(`Cadence API listening on http://127.0.0.1:${port}`);
});
