import { setTimeout as sleep } from 'node:timers/promises';
import { fetch, type Dispatcher } from 'undici';
import type { ModelInfo, RunEvent, TestSettings, Usage } from '../shared/types.js';
import { redact } from './security.js';

const MAX_BYTES = 2 * 1024 * 1024;
class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterMs = 0,
  ) {
    super(message);
  }
}
interface ProviderOptions {
  baseUrl: string;
  apiKey: string;
  dispatcher: Dispatcher;
  signal: AbortSignal;
}
async function limitedText(response: Awaited<ReturnType<typeof fetch>>): Promise<string> {
  let text = '',
    bytes = 0;
  const decoder = new TextDecoder();
  if (!response.body) throw new Error('API 返回了空响应。');
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > MAX_BYTES) {
      await response.body.cancel().catch(() => {});
      throw new Error('API 响应超过 2 MB 限制。');
    }
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
async function request(path: string, options: ProviderOptions, body?: unknown) {
  const response = await fetch(`${options.baseUrl}${path}`, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    dispatcher: options.dispatcher,
    headers: {
      ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}),
      'Content-Type': 'application/json',
      Accept: body ? 'text/event-stream, application/json' : 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: options.signal,
  });
  if (!response.ok) {
    const raw = await limitedText(response);
    let detail = '';
    try {
      const parsed = JSON.parse(raw);
      detail = parsed.error?.message || parsed.message || '';
    } catch {
      /* HTML errors must not leak upstream pages. */
    }
    const retryAfter = response.headers.get('retry-after');
    const delay = retryAfter
      ? /^\d+(\.\d+)?$/.test(retryAfter)
        ? Number(retryAfter) * 1000
        : Date.parse(retryAfter) - Date.now()
      : 0;
    throw new UpstreamError(
      redact(
        `HTTP ${response.status}${detail ? ` · ${detail}` : ' · 上游 API 请求失败'}`,
        options.apiKey,
      ),
      response.status,
      Math.max(0, Math.min(delay || 0, 30000)),
    );
  }
  return response;
}
export async function discoverModels(options: ProviderOptions): Promise<ModelInfo[]> {
  const response = await request('/models', options);
  const parsed = JSON.parse(await limitedText(response));
  if (!Array.isArray(parsed.data)) throw new Error('模型列表格式不兼容：响应中应包含 data 数组。');
  if (parsed.data.length > 5000) throw new Error('模型数量超过 5000，请使用更小的模型分组。');
  const models = new Map<string, ModelInfo>();
  for (const item of parsed.data) {
    if (typeof item?.id !== 'string' || !item.id.trim() || item.id.length > 256) continue;
    models.set(item.id, {
      id: item.id,
      ownedBy: typeof item.owned_by === 'string' ? item.owned_by.slice(0, 128) : 'unknown',
      created: typeof item.created === 'number' ? item.created : undefined,
    });
  }
  return [...models.values()].sort((a, b) => a.id.localeCompare(b.id));
}
function parseUsage(value: Record<string, number> | undefined): Usage | undefined {
  if (!value) return undefined;
  const number = (n: unknown) =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined;
  return {
    promptTokens: number(value.prompt_tokens),
    completionTokens: number(value.completion_tokens),
    totalTokens: number(value.total_tokens),
  };
}
export async function runCompletion(
  options: ProviderOptions & { modelId: string; settings: TestSettings },
  emit: (event: RunEvent) => void,
) {
  const started = performance.now();
  for (let attempt = 1; attempt <= options.settings.retries + 1; attempt++) {
    emit({ type: 'start', attempt });
    let output = '',
      ttftMs: number | undefined,
      usage: Usage | undefined,
      finishReason: string | undefined;
    try {
      const response = await request('/chat/completions', options, {
        model: options.modelId,
        messages: [{ role: 'user', content: options.settings.prompt }],
        stream: true,
        [options.settings.tokenParameter]: options.settings.maxTokens,
      });
      const isStream = response.headers.get('content-type')?.includes('text/event-stream');
      const acceptText = (text: unknown) => {
        if (typeof text !== 'string' || !text) return;
        if (isStream) ttftMs ??= Math.round(performance.now() - started);
        output += text;
        if (output.length > MAX_BYTES) throw new Error('模型输出超过大小限制。');
        emit({ type: 'delta', text });
      };
      if (isStream) {
        if (!response.body) throw new Error('API 返回了空响应。');
        const decoder = new TextDecoder();
        let buffer = '',
          bytes = 0,
          finished = false,
          streamDone = false;
        const processFrame = (frame: string) => {
          const data = frame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart())
            .join('\n')
            .trim();
          if (!data) return;
          if (data === '[DONE]') {
            finished = true;
            streamDone = true;
            return;
          }
          const event = JSON.parse(data);
          if (event.error)
            throw new Error(redact(event.error.message || '上游流式响应错误。', options.apiKey));
          acceptText(event.choices?.[0]?.delta?.content);
          if (event.usage) usage = parseUsage(event.usage);
          if (typeof event.choices?.[0]?.finish_reason === 'string') {
            finishReason = event.choices[0].finish_reason;
            finished = true;
          }
        };
        for await (const chunk of response.body) {
          bytes += chunk.length;
          if (bytes > MAX_BYTES) throw new Error('模型响应超过 2 MB 限制。');
          buffer += decoder.decode(chunk, { stream: true });
          buffer = buffer.replace(/\r\n/g, '\n');
          let index: number;
          while ((index = buffer.indexOf('\n\n')) !== -1) {
            processFrame(buffer.slice(0, index));
            buffer = buffer.slice(index + 2);
          }
          if (streamDone) break;
        }
        buffer += decoder.decode();
        if (!streamDone && buffer.trim()) processFrame(buffer);
        if (!finished) throw new Error('上游连接提前结束，未收到完整完成事件。');
      } else {
        const data = JSON.parse(await limitedText(response));
        acceptText(data.choices?.[0]?.message?.content);
        usage = parseUsage(data.usage);
        if (typeof data.choices?.[0]?.finish_reason === 'string')
          finishReason = data.choices[0].finish_reason;
      }
      if (!output.trim())
        throw new Error(
          finishReason === 'length'
            ? '模型达到输出上限，未返回可评分文本。'
            : '模型未返回文本。请确认模型支持 Chat Completions，或增加输出上限。',
        );
      emit({
        type: 'done',
        output,
        elapsedMs: Math.round(performance.now() - started),
        ttftMs,
        usage,
        attempts: attempt,
        finishReason,
      });
      return;
    } catch (error) {
      options.signal.throwIfAborted();
      const retryable =
        error instanceof UpstreamError && (error.status === 429 || error.status >= 500);
      if (!retryable || output || attempt > options.settings.retries) throw error;
      const delayMs = Math.max(
        error.retryAfterMs,
        700 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250),
      );
      emit({ type: 'retry', attempt, delayMs });
      await sleep(delayMs, undefined, { signal: options.signal });
    }
  }
}
