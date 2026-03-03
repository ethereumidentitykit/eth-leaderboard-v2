import { buildApp } from './app';

const PORT = parseInt(process.env.PORT || '4000', 10);

async function start() {
  const app = await buildApp();

  await app.listen({ port: PORT, host: '0.0.0.0' });
  console.log(`[api] Server listening on port ${PORT}`);
}

start().catch((err) => {
  console.error('[api] Failed to start:', err);
  process.exit(1);
});
