import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../server/app';
import { DEFAULT_SETTINGS } from '../shared/types';

let upstream: Server;
let baseUrl: string;
const attempts = new Map<string, number>();
let sawCancellation = false;
let burstActive = 0,
  burstPeak = 0;
const app = await buildApp({
  policy: { allowPrivate: true, allowedHosts: ['127.0.0.1'] },
  accessToken: 'test-workspace-token',
  maxConcurrent: 2,
  staticRoot: './nonexistent-test-assets',
});
let appUrl: string;
const secret = 'test-upstream-key';
const headers = { 'content-type': 'application/json', 'x-access-token': 'test-workspace-token' };
const payload = (modelId: string, overrides = {}) => ({
  baseUrl,
  apiKey: secret,
  modelId,
  settings: { ...DEFAULT_SETTINGS, ...overrides },
});
const events = (text: string) =>
  text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));

beforeAll(async () => {
  upstream = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${secret}`) {
      response.writeHead(401).end();
      return;
    }
    if (request.url === '/v1/models') {
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          data: [
            { id: 'stream', owned_by: '测试服务' },
            { id: 'stream' },
            { id: 'json', owned_by: 'local' },
            { other: 'skip' },
          ],
        }),
      );
      return;
    }
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    const model = body.model;
    if (model.startsWith('burst-')) {
      burstActive++;
      burstPeak = Math.max(burstPeak, burstActive);
      response.on('close', () => {
        burstActive--;
      });
    }
    const attempt = (attempts.get(model) || 0) + 1;
    attempts.set(model, attempt);
    if (model === 'rate-limit' && attempt === 1) {
      response.writeHead(429, { 'content-type': 'application/json', 'retry-after': '0' });
      response.end(JSON.stringify({ error: { message: 'Please retry' } }));
      return;
    }
    if (model === 'denied') {
      response.writeHead(401, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: `Invalid key ${secret}` } }));
      return;
    }
    if (model === 'json') {
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '<svg xmlns="http://www.w3.org/2000/svg"><text>鹈鹕</text></svg>',
              },
            },
          ],
          usage: { completion_tokens: 25 },
        }),
      );
      return;
    }
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.flushHeaders();
    if (model === 'slow') {
      const timer = setInterval(() => response.write(': heartbeat\n\n'), 30);
      response.on('close', () => {
        sawCancellation = true;
        clearInterval(timer);
      });
      return;
    }
    const content = '<svg xmlns="http://www.w3.org/2000/svg"><text>鹈鹕骑车</text></svg>';
    const frame = `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\r\n\r\n`;
    const bytes = Buffer.from(frame);
    const split = bytes.indexOf(Buffer.from('鹈')) + 1;
    response.write(bytes.subarray(0, split));
    setTimeout(() => {
      response.write(bytes.subarray(split));
      if (model === 'truncated') {
        response.end();
        return;
      }
      if (model === 'sentinel-open') {
        response.write('data: [DONE]\n\n');
        const timer = setInterval(() => response.write(': heartbeat\n\n'), 30);
        response.on('close', () => clearInterval(timer));
        return;
      }
      response.end(
        `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: model === 'output-limited' ? 'length' : 'stop' }], usage: { completion_tokens: 20, total_tokens: 50 } })}\n\ndata: [DONE]\n\n`,
      );
    }, 10);
  });
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}/v1`;
  appUrl = await app.listen({ port: 0, host: '127.0.0.1' });
});
afterAll(async () => {
  await app.close();
  upstream.closeAllConnections();
  await new Promise<void>((resolve) => upstream.close(() => resolve()));
});

describe('real HTTP API contract', () => {
  it('requires workspace authentication and blocks cross-site requests', async () => {
    expect(
      (await app.inject({ method: 'POST', url: '/api/models', payload: { baseUrl } })).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/models',
          headers: { ...headers, origin: 'https://other.invalid' },
          payload: { baseUrl },
        })
      ).statusCode,
    ).toBe(403);
  });
  it('discovers models, normalizes metadata and removes duplicates', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/models',
      headers,
      payload: { baseUrl, apiKey: secret },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().models.map((m: { id: string }) => m.id)).toEqual(['json', 'stream']);
    expect(response.body).not.toContain(secret);
  });
  it('decodes split UTF-8 SSE, completion and usage events', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('stream'),
    });
    const result = events(response.body).at(-1);
    expect(result.type).toBe('done');
    expect(result.output).toContain('鹈鹕骑车');
    expect(result.usage.completionTokens).toBe(20);
    expect(result.ttftMs).toBeGreaterThanOrEqual(0);
  });
  it('accepts a compatible non-stream JSON fallback', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('json'),
    });
    expect(events(response.body).at(-1).output).toContain('鹈鹕');
  });
  it('preserves an output-limit finish reason without issuing another request', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('output-limited', { retries: 0, maxTokens: 512 }),
    });
    expect(events(response.body).at(-1)).toMatchObject({
      type: 'done',
      finishReason: 'length',
      attempts: 1,
    });
    expect(attempts.get('output-limited')).toBe(1);
  });
  it('finishes at DONE even when an upstream leaves the connection open', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('sentinel-open'),
    });
    expect(events(response.body).at(-1).type).toBe('done');
  });
  it('retries a 429 once and retains attempt count', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('rate-limit'),
    });
    expect(events(response.body).some((event) => event.type === 'retry')).toBe(true);
    expect(events(response.body).at(-1).attempts).toBe(2);
  });
  it('does not retry 401 and redacts provider secrets', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('denied'),
    });
    expect(events(response.body).at(-1).type).toBe('error');
    expect(response.body).not.toContain(secret);
    expect(attempts.get('denied')).toBe(1);
  });
  it('rejects an incomplete stream even if a drawing was received', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('truncated'),
    });
    expect(events(response.body).at(-1).type).toBe('error');
    expect(attempts.get('truncated')).toBe(1);
  });
  it('validates request limits before contacting upstream', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('stream', { concurrency: 99 }),
    });
    expect(response.statusCode).toBe(400);
  });
  it('enforces a global concurrency of two across twelve parallel HTTP requests', async () => {
    const responses = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        fetch(`${appUrl}/api/test`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload(`burst-${index}`)),
        }).then((response) => response.text()),
      ),
    );
    expect(responses.every((response) => events(response).at(-1).type === 'done')).toBe(true);
    expect(burstPeak).toBe(2);
    expect(burstActive).toBe(0);
  });
  it('ends an unresponsive generation at its total timeout and releases the slot', async () => {
    const response = await fetch(`${appUrl}/api/test`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload('slow', { timeoutSeconds: 10 })),
    });
    expect(events(await response.text()).at(-1).message).toContain('超时');
    const next = await app.inject({
      method: 'POST',
      url: '/api/test',
      headers,
      payload: payload('stream'),
    });
    expect(events(next.body).at(-1).type).toBe('done');
  }, 15000);
  it('cancels the upstream connection when the browser disconnects', async () => {
    sawCancellation = false;
    const controller = new AbortController();
    const response = await fetch(`${appUrl}/api/test`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload('slow')),
      signal: controller.signal,
    });
    const reader = response.body!.getReader();
    await reader.read();
    await new Promise((resolve) => setTimeout(resolve, 80));
    controller.abort();
    await reader.cancel().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(sawCancellation).toBe(true);
  });
});
