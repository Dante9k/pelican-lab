import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import {
  createDispatcher,
  equalSecret,
  normalizeBaseUrl,
  redact,
  type NetworkPolicy,
} from './security.js';
import { Semaphore } from './queue.js';
import { discoverModels, runCompletion } from './provider.js';

const connectionSchema = z.object({
  baseUrl: z.string().min(1).max(2048),
  apiKey: z
    .string()
    .max(4096)
    .refine((value) => !/[\r\n]/.test(value)),
});
const testSchema = connectionSchema.extend({
  modelId: z.string().min(1).max(256),
  settings: z.object({
    concurrency: z.number().int().min(1).max(12),
    timeoutSeconds: z.number().int().min(10).max(300),
    retries: z.number().int().min(0).max(3),
    maxTokens: z.number().int().min(256).max(32768),
    tokenParameter: z.enum(['max_tokens', 'max_completion_tokens']),
    prompt: z.string().trim().min(1).max(12000),
  }),
});
export interface AppOptions {
  policy: NetworkPolicy;
  accessToken?: string;
  maxConcurrent?: number;
  staticRoot?: string;
}
export async function buildApp(options: AppOptions) {
  const app = Fastify({
    logger: false,
    bodyLimit: 64 * 1024,
    requestTimeout: 330000,
    forceCloseConnections: true,
  });
  const dispatcher = createDispatcher(options.policy);
  const queue = new Semaphore(options.maxConcurrent ?? 12);
  app.addHook('onClose', async () => {
    await dispatcher.destroy();
  });
  app.addHook('onRequest', async (request, reply) => {
    reply
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header('X-Frame-Options', 'DENY');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    if (!request.url.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    if (
      !options.accessToken &&
      !['localhost', '127.0.0.1', '::1', '[::1]'].includes(request.hostname)
    ) {
      return reply.code(403).send({ error: '本地工作区仅允许通过回环主机名访问。' });
    }
    if (request.url === '/api/health') return;
    if (request.headers['sec-fetch-site'] === 'cross-site')
      return reply.code(403).send({ error: '不允许跨站 API 请求。' });
    const origin = request.headers.origin;
    if (origin) {
      let host = '';
      try {
        host = new URL(origin).host;
      } catch {
        return reply.code(403).send({ error: '无效请求来源。' });
      }
      if (host !== request.headers.host)
        return reply.code(403).send({ error: '请求来源与服务地址不匹配。' });
    }
    if (
      options.accessToken &&
      !equalSecret(String(request.headers['x-access-token'] ?? ''), options.accessToken)
    ) {
      return reply.code(401).send({ error: '请在连接设置中填写正确的工作区访问口令。' });
    }
  });
  app.setErrorHandler((error, _request, reply) => {
    const status =
      typeof error === 'object' && error && 'statusCode' in error ? Number(error.statusCode) : 500;
    reply.code(status >= 400 && status < 600 ? status : 500).send({
      error:
        status === 413
          ? '请求内容过大。'
          : status === 400
            ? '请求格式不正确。'
            : '服务器无法处理请求。',
    });
  });
  app.get('/api/health', async () => ({
    ok: true,
    version: '1.0.0',
    authenticationRequired: Boolean(options.accessToken),
  }));
  app.post('/api/models', async (request, reply) => {
    const parsed = connectionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: '连接参数格式不正确。' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('获取模型列表超时。')), 20000);
    const onClose = () => {
      if (!reply.raw.writableEnded) controller.abort();
    };
    reply.raw.on('close', onClose);
    let release: (() => void) | undefined;
    try {
      const baseUrl = normalizeBaseUrl(parsed.data.baseUrl, options.policy);
      release = await queue.acquire(controller.signal);
      const models = await discoverModels({
        ...parsed.data,
        baseUrl,
        dispatcher,
        signal: controller.signal,
      });
      return { models, baseUrl };
    } catch (error) {
      const message = controller.signal.aborted
        ? '获取模型列表超时或已取消。'
        : error instanceof Error
          ? error.message
          : '连接失败。';
      return reply.code(400).send({ error: redact(message, parsed.data.apiKey) });
    } finally {
      clearTimeout(timer);
      reply.raw.off('close', onClose);
      release?.();
    }
  });
  app.post('/api/test', async (request, reply) => {
    const parsed = testSchema.safeParse(request.body);
    if (!parsed.success)
      return reply.code(400).send({ error: '测试参数无效，请检查并发、超时和输出上限。' });
    let baseUrl: string;
    try {
      baseUrl = normalizeBaseUrl(parsed.data.baseUrl, options.policy);
    } catch (error) {
      return reply.code(400).send({ error: (error as Error).message });
    }
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error('模型请求超时。')),
      parsed.data.settings.timeoutSeconds * 1000,
    );
    const onClose = () => {
      if (!reply.raw.writableEnded) controller.abort();
    };
    reply.raw.on('close', onClose);
    reply.hijack();
    for (const [name, value] of Object.entries(reply.getHeaders()))
      if (value !== undefined) reply.raw.setHeader(name, value);
    reply.raw.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.flushHeaders();
    const heartbeat = setInterval(() => {
      if (!reply.raw.destroyed) reply.raw.write('\n');
    }, 10000);
    const emit = (event: unknown) => {
      if (!reply.raw.destroyed) reply.raw.write(`${JSON.stringify(event)}\n`);
    };
    let release: (() => void) | undefined;
    try {
      release = await queue.acquire(controller.signal);
      controller.signal.throwIfAborted();
      await runCompletion({ ...parsed.data, baseUrl, dispatcher, signal: controller.signal }, emit);
    } catch (error) {
      const message = controller.signal.aborted
        ? '请求已取消或超过总超时时间。'
        : error instanceof Error
          ? error.message
          : '模型请求失败。';
      emit({ type: 'error', message: redact(message, parsed.data.apiKey) });
    } finally {
      clearTimeout(timer);
      clearInterval(heartbeat);
      release?.();
      reply.raw.off('close', onClose);
      reply.raw.end();
    }
  });
  const staticRoot = options.staticRoot ?? resolve('dist');
  if (existsSync(staticRoot)) {
    await app.register(fastifyStatic, { root: staticRoot, maxAge: '1h' });
    app.setNotFoundHandler((request, reply) =>
      request.url.startsWith('/api/')
        ? reply.code(404).send({ error: '接口不存在。' })
        : reply.sendFile('index.html', { maxAge: 0 }),
    );
  }
  return app;
}
