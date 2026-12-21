import { loadEnvFile } from 'node:process';
import { buildApp } from './app.js';

try {
  loadEnvFile('.env');
} catch {
  /* Environment files are optional. */
}
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 8787);
const accessToken = process.env.APP_ACCESS_TOKEN || '';
const maxConcurrent = Number(process.env.MAX_CONCURRENT || 12);
if (!['127.0.0.1', 'localhost', '::1'].includes(host) && accessToken.length < 16)
  throw new Error('外部部署必须设置至少 16 字符的 APP_ACCESS_TOKEN。');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 必须是有效端口。');
if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 64)
  throw new Error('MAX_CONCURRENT 必须在 1–64 之间。');
const app = await buildApp({
  policy: {
    allowPrivate: process.env.ALLOW_PRIVATE_NETWORK === 'true',
    allowedHosts: (process.env.UPSTREAM_ALLOWLIST || '')
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  },
  accessToken,
  maxConcurrent,
});
await app.listen({ host, port });
console.info(`Pelican Lab API: http://${host}:${port}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void app.close();
  });
