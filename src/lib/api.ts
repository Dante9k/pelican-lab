import type { Connection, ModelInfo, RunEvent, TestSettings } from '../../shared/types';

async function post(path: string, connection: Connection, data: object, signal: AbortSignal) {
  const response = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(connection.accessToken ? { 'X-Access-Token': connection.accessToken } : {}),
    },
    body: JSON.stringify({ baseUrl: connection.baseUrl, apiKey: connection.apiKey, ...data }),
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `请求失败（HTTP ${response.status}）`);
  }
  return response;
}
export async function fetchModels(
  connection: Connection,
  signal: AbortSignal,
): Promise<{ models: ModelInfo[]; baseUrl: string }> {
  const response = await post('/api/models', connection, {}, signal);
  return response.json();
}
export async function testModel(
  connection: Connection,
  modelId: string,
  settings: TestSettings,
  signal: AbortSignal,
  onEvent: (event: RunEvent) => void,
) {
  const response = await post('/api/test', connection, { modelId, settings }, signal);
  if (!response.body) throw new Error('浏览器未接收到响应流。');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '',
    completed = false;
  const line = (raw: string) => {
    if (!raw.trim()) return;
    const event: RunEvent = JSON.parse(raw);
    onEvent(event);
    if (event.type === 'error') throw new Error(event.message);
    if (event.type === 'done') completed = true;
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index: number;
      while ((index = buffer.indexOf('\n')) >= 0) {
        line(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) line(buffer);
    if (!completed) throw new Error('连接提前断开，测试未完成。');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
