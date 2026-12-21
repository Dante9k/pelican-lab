import type { BenchmarkCase, BenchmarkModelResult, BenchmarkPlan } from '../../shared/benchmarks';
import type { Connection, ModelInfo, RunEvent, RunRecord, TestSettings } from '../../shared/types';
import { MAX_BENCHMARK_REQUESTS } from './catalog';
import { gradeAnswer, isCompleted } from './scoring';

export type BenchmarkTransport = (
  connection: Connection,
  modelId: string,
  settings: TestSettings,
  signal: AbortSignal,
  emit: (event: RunEvent) => void,
) => Promise<void>;
export interface BenchmarkUpdate {
  models: BenchmarkModelResult[];
  done: number;
  total: number;
}
interface Options {
  models: ModelInfo[];
  plan: BenchmarkPlan;
  connection: Connection;
  settings: TestSettings;
  demo: boolean;
  signal: AbortSignal;
  transport: BenchmarkTransport;
  onUpdate: (update: BenchmarkUpdate) => void;
}
function snapshot(models: BenchmarkModelResult[]): BenchmarkModelResult[] {
  return models.map((model) => ({ ...model, cases: model.cases.map((test) => ({ ...test })) }));
}
function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
async function demoResponse(
  test: BenchmarkCase,
  modelIndex: number,
  signal: AbortSignal,
  emit: (event: RunEvent) => void,
) {
  emit({ type: 'start', attempt: 1 });
  await delay(130 + (modelIndex % 3) * 30, signal);
  // These are deterministic UI fixtures, never measurements of the named models.
  const output =
    modelIndex % 3 === 2 ? 'This is a deliberately incorrect demo response.' : test.demoAnswer;
  emit({ type: 'delta', text: output });
  await delay(100, signal);
  emit({
    type: 'done',
    output,
    elapsedMs: 230 + (modelIndex % 3) * 30,
    ttftMs: 130 + (modelIndex % 3) * 30,
    attempts: 1,
  });
}
export async function executeBenchmark(options: Options): Promise<RunRecord> {
  const { models, plan, connection, demo, signal, transport, onUpdate } = options;
  if (!models.length || !plan.cases.length) throw new Error('请选择模型和测试套件。');
  const total = models.length * plan.cases.length;
  if (total > MAX_BENCHMARK_REQUESTS)
    throw new Error(`经济模式每轮最多 ${MAX_BENCHMARK_REQUESTS} 次调用，请减少模型或题目。`);
  if (
    new Set(models.map((x) => x.id)).size !== models.length ||
    new Set(plan.cases.map((x) => x.id)).size !== plan.cases.length
  )
    throw new Error('模型或题目 ID 重复。');
  if (![256, 512, 1024].includes(options.settings.maxTokens))
    throw new Error('经济模式的单题输出上限必须为 256、512 或 1024 tokens。');
  const settings = {
    ...options.settings,
    retries: 0,
    concurrency: Number.isFinite(options.settings.concurrency)
      ? Math.max(1, Math.min(2, Math.floor(options.settings.concurrency)))
      : 1,
    prompt: 'Benchmark prompts are stored in benchmark.plan.cases.',
  };
  const startedAt = new Date().toISOString();
  const working: BenchmarkModelResult[] = models.map((model) => ({
    modelId: model.id,
    cases: plan.cases.map((test) => ({
      caseId: test.id,
      suiteId: test.suiteId,
      status: 'queued',
      output: '',
    })),
  }));
  // Round-robin tasks keep all selected models progressing together under the same concurrency limit.
  const jobs = plan.cases.flatMap((test, caseIndex) =>
    models.map((_, modelIndex) => ({ test, caseIndex, modelIndex })),
  );
  let cursor = 0,
    characters = 0,
    dirty = true;
  const flush = () => {
    if (dirty) {
      onUpdate({
        models: snapshot(working),
        done: working.flatMap((x) => x.cases).filter(isCompleted).length,
        total,
      });
      dirty = false;
    }
  };
  flush();
  const timer = setInterval(flush, 100);
  const memoryAbort = new AbortController();
  const combined = AbortSignal.any([signal, memoryAbort.signal]);
  const worker = async () => {
    while (!combined.aborted && cursor < jobs.length) {
      const { test, caseIndex, modelIndex } = jobs[cursor++];
      const result = working[modelIndex].cases[caseIndex];
      result.status = 'running';
      dirty = true;
      let received = false;
      const emit = (event: RunEvent) => {
        if (event.type === 'start') result.attempts = event.attempt;
        if (event.type === 'delta') {
          characters += event.text.length;
          if (characters > 2_000_000) {
            memoryAbort.abort(new Error('本轮输出达到内存保护上限。'));
            throw memoryAbort.signal.reason;
          }
          result.output += event.text;
        }
        if (event.type === 'error') throw new Error(event.message);
        if (event.type === 'done') {
          if (event.output.length > 100_000) throw new Error('单题响应过长，未评分。');
          received = true;
          result.output = event.output;
          const grade = gradeAnswer(test, event.output);
          result.checks = grade.checks;
          result.status = grade.passed ? 'passed' : 'failed';
          result.elapsedMs = event.elapsedMs;
          result.ttftMs = event.ttftMs;
          result.usage = event.usage;
          result.attempts = event.attempts;
          result.finishReason = event.finishReason;
          if (event.finishReason === 'length' || event.finishReason === 'content_filter') {
            result.status = 'failed';
            result.checks = undefined;
            result.error =
              event.finishReason === 'length'
                ? '回答达到单题输出上限，未判为通过；未自动重试。'
                : '服务商过滤了回答，未判为通过；未自动重试。';
          }
        }
        dirty = true;
      };
      try {
        if (demo) await demoResponse(test, modelIndex, combined, emit);
        else
          await transport(
            connection,
            models[modelIndex].id,
            { ...settings, prompt: test.prompt },
            combined,
            emit,
          );
        if (!received) throw new Error('响应提前结束，未评分。');
      } catch (error) {
        result.status = combined.aborted ? 'cancelled' : 'error';
        result.checks = undefined;
        result.error = combined.aborted
          ? memoryAbort.signal.aborted
            ? '达到内存保护上限。'
            : '测试已停止。'
          : error instanceof Error
            ? error.message
            : '请求失败。';
      }
      dirty = true;
      flush();
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(settings.concurrency, total) }, worker));
    for (const model of working)
      for (const result of model.cases)
        if (result.status === 'queued') {
          result.status = 'cancelled';
          result.error = '尚未开始，已取消。';
        }
    dirty = true;
    flush();
    return {
      id: crypto.randomUUID(),
      startedAt,
      finishedAt: new Date().toISOString(),
      endpoint: demo ? 'demo://pelican-benchmark' : connection.baseUrl,
      demo,
      settings,
      results: working.map((model) => ({
        modelId: model.modelId,
        status: model.cases.some((x) => x.status === 'cancelled')
          ? 'cancelled'
          : model.cases.every((x) => x.status === 'error')
            ? 'error'
            : 'success',
        output: 'See benchmark.models for question-level results.',
      })),
      benchmark: {
        plan,
        models: snapshot(working),
        complete: !working.some((x) => x.cases.some((c) => c.status === 'cancelled')),
      },
    };
  } finally {
    clearInterval(timer);
  }
}
