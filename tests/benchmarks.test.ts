import { describe, expect, it, vi } from 'vitest';
import type { BenchmarkCase, BenchmarkPlan, CheckRule } from '../shared/benchmarks';
import {
  DEFAULT_SETTINGS,
  type Connection,
  type ModelInfo,
  type TestSettings,
} from '../shared/types';
import { BENCHMARK_SUITES, createBenchmarkPlan, DEFAULT_SUITES } from '../src/benchmarks/catalog';
import {
  executeBenchmark,
  type BenchmarkTransport,
  type BenchmarkUpdate,
} from '../src/benchmarks/runner';
import { finalAnswer, gradeAnswer, summarizeModel } from '../src/benchmarks/scoring';

const plan = createBenchmarkPlan(DEFAULT_SUITES, 'quick');
const connection: Connection = {
  baseUrl: 'https://example.invalid/v1',
  apiKey: 'test-api-key-fixture',
  accessToken: 'test-workspace-fixture',
};
const models: ModelInfo[] = [
  { id: 'model-a', ownedBy: 'test' },
  { id: 'model-b', ownedBy: 'test' },
];
function fixture(rules: CheckRule[]): BenchmarkCase {
  return { ...plan.cases[0], rules };
}
const successful: BenchmarkTransport = async (_connection, _model, settings, _signal, emit) => {
  const test = BENCHMARK_SUITES.flatMap((suite) => suite.cases).find(
    (test) => test.prompt === settings.prompt,
  )!;
  emit({ type: 'start', attempt: 1 });
  emit({ type: 'delta', text: test.demoAnswer });
  emit({
    type: 'done',
    output: test.demoAnswer,
    elapsedMs: 200,
    ttftMs: 0,
    attempts: 1,
    usage: { completionTokens: 10 },
  });
};
function run(
  overrides: {
    plan?: BenchmarkPlan;
    models?: ModelInfo[];
    settings?: TestSettings;
    signal?: AbortSignal;
    transport?: BenchmarkTransport;
    onUpdate?: (update: BenchmarkUpdate) => void;
  } = {},
) {
  return executeBenchmark({
    models,
    plan,
    connection,
    demo: false,
    settings: { ...DEFAULT_SETTINGS, maxTokens: 512 },
    signal: new AbortController().signal,
    transport: successful,
    onUpdate: () => {},
    ...overrides,
  });
}

describe('small, reproducible benchmark plans', () => {
  it('defaults to five questions and leaves expensive retrieval opt-in', () => {
    expect(plan.cases).toHaveLength(5);
    expect(plan.suiteIds).toEqual(DEFAULT_SUITES);
    expect(plan.suiteIds).not.toContain('retrieval');
    expect(createBenchmarkPlan(DEFAULT_SUITES, 'full').cases).toHaveLength(15);
    expect(createBenchmarkPlan([...DEFAULT_SUITES, ...DEFAULT_SUITES], 'quick')).toEqual(plan);
  });
  it('has unique IDs, bounded prompts, source IDs and reference answers that pass every checker', () => {
    const cases = BENCHMARK_SUITES.flatMap((suite) => suite.cases);
    expect(new Set(cases.map((test) => test.id)).size).toBe(cases.length);
    for (const test of cases) {
      expect(test.prompt.length, test.id).toBeLessThanOrEqual(12000);
      expect(test.sourceId, test.id).not.toBe('');
      expect(gradeAnswer(test, test.demoAnswer).passed, test.id).toBe(true);
      expect(gradeAnswer(test, '').passed, test.id).toBe(false);
    }
  });
});

describe('deterministic answer grading', () => {
  it('accepts a final answer without substring-based guessing', () => {
    const test = fixture([{ kind: 'exact', expected: 'B', caseInsensitive: true }]);
    expect(finalAnswer('Reasoning\nFINAL: (B)')).toBe('B');
    expect(gradeAnswer(test, 'Reasoning\nFINAL: b').passed).toBe(true);
    expect(gradeAnswer(test, 'The answer might be B or C.').passed).toBe(false);
    expect(gradeAnswer(test, 'FINAL: B\nBut possibly C').passed).toBe(false);
  });
  it('normalizes numeric formatting while rejecting wrong values and prose', () => {
    const test = fixture([{ kind: 'number', expected: '1600' }]);
    expect(gradeAnswer(test, 'FINAL: 1,600.00').passed).toBe(true);
    for (const output of ['16000', '1600 or 1601', '1,60,0', 'Infinity', '$1600'])
      expect(gradeAnswer(test, output).passed).toBe(false);
  });
  it('compares JSON structurally, preserving types, array order and exact keys', () => {
    const test = fixture([{ kind: 'json', expected: { count: 7, tags: ['a', 'b'] } }]);
    expect(gradeAnswer(test, '{"tags":["a","b"],"count":7}').passed).toBe(true);
    for (const output of [
      '{"count":"7","tags":["a","b"]}',
      '{"count":7,"tags":["b","a"]}',
      '{"count":7,"tags":["a","b"],"extra":true}',
      '```json\n{"count":7,"tags":["a","b"]}\n```',
    ])
      expect(gradeAnswer(test, output).passed).toBe(false);
  });
  it('requires all instruction constraints and reports the failed rule', () => {
    const test = BENCHMARK_SUITES.find((suite) => suite.id === 'instructions')!.cases[0];
    const result = gradeAnswer(test, '- THE PELICAN RIDES\n- TWO WHEELS SPIN\n- the road is open');
    expect(result.passed).toBe(false);
    expect(result.checks.filter((check) => !check.passed)).toEqual([
      { label: '英文字母全部大写', passed: false },
    ]);
  });
});

describe('benchmark execution and spending limits', () => {
  it('does not award a pass to a response terminated by the output limit', async () => {
    const record = await run({
      models: [models[0]],
      plan: { ...plan, cases: plan.cases.slice(0, 1) },
      transport: async (_c, _m, _s, _a, emit) =>
        emit({
          type: 'done',
          output: plan.cases[0].demoAnswer,
          elapsedMs: 100,
          attempts: 1,
          finishReason: 'length',
        }),
    });
    expect(record.benchmark?.models[0].cases[0]).toMatchObject({
      status: 'failed',
      finishReason: 'length',
    });
    expect(record.benchmark?.models[0].cases[0].error).toContain('未自动重试');
  });
  it('blocks oversized runs and unbounded output before any request', async () => {
    const transport = vi.fn(successful);
    await expect(
      run({
        models: [...models, { id: 'c', ownedBy: 'test' }],
        plan: createBenchmarkPlan(DEFAULT_SUITES, 'full'),
        transport,
      }),
    ).rejects.toThrow('最多 20');
    await expect(run({ settings: DEFAULT_SETTINGS, transport })).rejects.toThrow('输出上限');
    await expect(run({ models: [models[0], models[0]], transport })).rejects.toThrow('ID 重复');
    expect(transport).not.toHaveBeenCalled();
  });
  it('caps concurrency at two, disables retries and sends only the question prompt', async () => {
    let active = 0,
      peak = 0;
    const transport = vi.fn<BenchmarkTransport>(async (...args) => {
      const [, , settings] = args;
      expect(settings.retries).toBe(0);
      expect(settings.maxTokens).toBe(512);
      expect(plan.cases.some((test) => test.prompt === settings.prompt)).toBe(true);
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      await successful(...args);
      active--;
    });
    const updates: BenchmarkUpdate[] = [];
    const record = await run({ transport, onUpdate: (update) => updates.push(update) });
    expect(transport).toHaveBeenCalledTimes(10);
    expect(peak).toBe(2);
    expect(record.settings.retries).toBe(0);
    expect(record.benchmark?.complete).toBe(true);
    expect(record.benchmark?.models.map(summarizeModel).map((result) => result.score)).toEqual([
      100, 100,
    ]);
    expect(record.benchmark?.models[0].cases[0].ttftMs).toBe(0);
    expect(updates[0].models[0].cases[0].status).toBe('queued');
    expect(updates.at(-1)?.done).toBe(10);
    expect(JSON.stringify(record)).not.toMatch(
      /test-api-key-fixture|test-workspace-fixture|apiKey|accessToken/,
    );
    expect(record.benchmark?.plan).toEqual(plan);
  });
  it('records network failures once, without retrying or counting them as passes', async () => {
    const transport = vi.fn<BenchmarkTransport>(async (...args) => {
      if (args[2].prompt === plan.cases[0].prompt) throw new Error('HTTP 429');
      await successful(...args);
    });
    const record = await run({ transport, models: [models[0]] });
    expect(transport).toHaveBeenCalledTimes(5);
    expect(record.benchmark?.models[0].cases[0]).toMatchObject({
      status: 'error',
      error: 'HTTP 429',
    });
    expect(summarizeModel(record.benchmark!.models[0])).toMatchObject({
      total: 5,
      passed: 4,
      score: 80,
      complete: true,
    });
  });
  it('stops queued calls after cancellation and preserves a partial report', async () => {
    const abort = new AbortController();
    const transport = vi.fn<BenchmarkTransport>(async (...args) => {
      await successful(...args);
      abort.abort();
    });
    const record = await run({
      transport,
      models: [models[0]],
      signal: abort.signal,
      settings: { ...DEFAULT_SETTINGS, concurrency: 1, maxTokens: 256 },
    });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(record.benchmark?.complete).toBe(false);
    expect(record.benchmark?.models[0].cases.map((test) => test.status)).toEqual([
      'passed',
      'cancelled',
      'cancelled',
      'cancelled',
      'cancelled',
    ]);
    expect(summarizeModel(record.benchmark!.models[0])).toMatchObject({
      total: 5,
      passed: 1,
      score: 20,
      complete: false,
    });
  });
  it('does not dispatch any request when already cancelled', async () => {
    const transport = vi.fn(successful);
    const record = await run({ transport, signal: AbortSignal.abort() });
    expect(transport).not.toHaveBeenCalled();
    expect(record.benchmark?.complete).toBe(false);
  });
  it('distinguishes incorrect answers from truncated responses', async () => {
    const smallPlan = { ...plan, cases: plan.cases.slice(0, 1) };
    const incorrect = await run({
      plan: smallPlan,
      models: [models[0]],
      transport: async (_c, _m, _s, _a, emit) =>
        emit({ type: 'done', output: 'wrong', elapsedMs: 100, attempts: 1 }),
    });
    expect(incorrect.benchmark?.models[0].cases[0].status).toBe('failed');
    const truncated = await run({
      plan: smallPlan,
      models: [models[0]],
      transport: async (_c, _m, _s, _a, emit) => emit({ type: 'delta', text: 'B' }),
    });
    expect(truncated.benchmark?.models[0].cases[0]).toMatchObject({
      status: 'error',
      error: '响应提前结束，未评分。',
    });
  });
});
