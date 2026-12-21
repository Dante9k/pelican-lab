import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Connection,
  ModelInfo,
  RunEvent,
  RunRecord,
  TestResult,
  TestSettings,
} from '../../shared/types';
import { testModel } from '../lib/api';
import { runDemo } from '../lib/demo';
import { extractSvg } from '../lib/svg';

export function useRunner(onComplete: (record: RunRecord) => Promise<void>) {
  const [results, setResults] = useState<Record<string, TestResult>>(() => Object.create(null));
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(onComplete);
  latest.current = onComplete;
  useEffect(() => () => controller.current?.abort(), []);
  const start = useCallback(
    async (models: ModelInfo[], connection: Connection, settings: TestSettings, demo: boolean) => {
      if (controller.current || !models.length) return;
      const abort = new AbortController();
      controller.current = abort;
      const startedAt = new Date().toISOString();
      const working: Record<string, TestResult> = Object.fromEntries(
        models.map((model) => [model.id, { modelId: model.id, status: 'queued', output: '' }]),
      );
      setResults((previous) => Object.assign(Object.create(null), previous, working));
      setRunning(true);
      setProgress({ done: 0, total: models.length });
      let cursor = 0,
        dirty = false,
        done = 0,
        outputCharacters = 0;
      const flush = () => {
        if (dirty) {
          const snapshot = Object.fromEntries(
            Object.entries(working).map(([key, value]) => [key, { ...value }]),
          );
          setResults((previous) => Object.assign(Object.create(null), previous, snapshot));
          dirty = false;
        }
      };
      const timer = setInterval(flush, 100);
      const worker = async () => {
        while (!abort.signal.aborted && cursor < models.length) {
          const index = cursor++,
            model = models[index],
            result = working[model.id];
          result.status = 'running';
          dirty = true;
          const onEvent = (event: RunEvent) => {
            if (event.type === 'start') {
              result.attempts = event.attempt;
              result.output = '';
              result.error = undefined;
            }
            if (event.type === 'delta') {
              outputCharacters += event.text.length;
              if (outputCharacters > 16_000_000) {
                abort.abort(
                  new Error('本轮输出已达到浏览器内存保护上限，请减少模型数量后分批测试。'),
                );
                throw abort.signal.reason;
              }
              result.output += event.text;
            }
            if (event.type === 'retry')
              result.error = `上游繁忙，${(event.delayMs / 1000).toFixed(1)} 秒后重试`;
            if (event.type === 'done') {
              result.output = event.output;
              result.svg = extractSvg(event.output);
              result.status = result.svg ? 'success' : 'invalid';
              result.error = result.svg ? undefined : '已收到响应，但未找到可安全预览的完整 SVG。';
              result.elapsedMs = event.elapsedMs;
              result.ttftMs = event.ttftMs;
              result.usage = event.usage;
              result.attempts = event.attempts;
            }
            dirty = true;
          };
          try {
            if (demo) await runDemo(index, abort.signal, onEvent);
            else await testModel(connection, model.id, settings, abort.signal, onEvent);
          } catch (error) {
            result.status = abort.signal.aborted ? 'cancelled' : 'error';
            result.error = abort.signal.aborted
              ? abort.signal.reason instanceof Error && abort.signal.reason.name !== 'AbortError'
                ? abort.signal.reason.message
                : '测试已取消。'
              : error instanceof Error
                ? error.message
                : '请求失败。';
          } finally {
            result.finishedAt = new Date().toISOString();
            dirty = true;
            done++;
            setProgress({ done, total: models.length });
          }
        }
      };
      try {
        await Promise.all(
          Array.from({ length: Math.min(settings.concurrency, models.length) }, worker),
        );
        for (const result of Object.values(working))
          if (result.status === 'queued') {
            result.status = 'cancelled';
            result.error = '尚未开始，已取消。';
          }
        dirty = true;
        flush();
        await latest.current({
          id: crypto.randomUUID(),
          startedAt,
          finishedAt: new Date().toISOString(),
          endpoint: demo ? 'demo://pelican-lab' : connection.baseUrl,
          demo,
          settings: { ...settings },
          results: Object.values(working),
        });
      } finally {
        clearInterval(timer);
        controller.current = null;
        setRunning(false);
      }
    },
    [],
  );
  return {
    results,
    running,
    progress,
    start,
    cancel: () => controller.current?.abort(),
    reset: () => {
      if (!controller.current) {
        setResults(Object.create(null));
        setProgress({ done: 0, total: 0 });
      }
    },
  };
}
