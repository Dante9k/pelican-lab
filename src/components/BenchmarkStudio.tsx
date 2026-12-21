import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Download, Play, Search, Square } from 'lucide-react';
import type { BenchmarkPlan, BenchmarkSuite, BenchmarkSuiteId } from '../../shared/benchmarks';
import type { Connection, ModelInfo, TestSettings } from '../../shared/types';
import {
  BENCHMARK_SUITES,
  DEFAULT_SUITES,
  MAX_BENCHMARK_REQUESTS,
  BENCHMARK_MAX_TOKENS,
  createBenchmarkPlan,
} from '../benchmarks/catalog';
import type { BenchmarkRunner } from '../hooks/useBenchmarkRunner';
import { exportRun } from '../lib/history';
import { BenchmarkResults } from './BenchmarkResults';
import { Modal } from './Modal';
import '../benchmark.css';

interface Props {
  models: ModelInfo[];
  connection: Connection | null;
  settings: TestSettings;
  demo: boolean;
  busy: boolean;
  runner: BenchmarkRunner;
  onConnect: () => void;
}
export function BenchmarkStudio({
  models,
  connection,
  settings,
  demo,
  busy,
  runner,
  onConnect,
}: Props) {
  const [chosen, setChosen] = useState<Set<string>>(
    () => new Set(models.slice(0, 1).map((x) => x.id)),
  );
  const [suites, setSuites] = useState<BenchmarkSuiteId[]>(DEFAULT_SUITES);
  const [preset, setPreset] = useState<BenchmarkPlan['preset']>('quick');
  const [maxTokens, setMaxTokens] = useState(BENCHMARK_MAX_TOKENS);
  const [timeoutSeconds, setTimeoutSeconds] = useState(60);
  const [tokenParameter, setTokenParameter] = useState(settings.tokenParameter);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(30);
  const [info, setInfo] = useState<BenchmarkSuite | null>(null);
  useEffect(() => {
    setChosen(new Set(models.slice(0, 1).map((x) => x.id)));
    setSearch('');
    setLimit(30);
  }, [models]);
  const plan = useMemo(() => createBenchmarkPlan(suites, preset), [suites, preset]);
  const targets = models.filter((x) => chosen.has(x.id));
  const requests = targets.length * plan.cases.length;
  const overBudget = requests > MAX_BENCHMARK_REQUESTS;
  const filtered = models.filter((x) =>
    `${x.id} ${x.ownedBy}`.toLowerCase().includes(search.toLowerCase()),
  );
  const ready =
    targets.length > 0 && plan.cases.length > 0 && !overBudget && (demo || connection !== null);
  const toggleModel = (id: string) =>
    setChosen((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <section className="benchmark-studio" aria-label="综合能力评测">
      <div className="benchmark-section-heading">
        <div>
          <span className="eyebrow">PICK YOUR QUESTIONS</span>
          <h2>从五个维度，认识一个模型。</h2>
        </div>
        <span className="economy-badge">低开销 · 默认 5 题</span>
      </div>
      <div className="suite-grid">
        {BENCHMARK_SUITES.map((suite) => (
          <article
            key={suite.id}
            className={`suite-card ${suites.includes(suite.id) ? 'selected' : ''}`}
          >
            <label>
              <input
                type="checkbox"
                disabled={busy}
                aria-label={`启用 ${suite.name}`}
                checked={suites.includes(suite.id)}
                onChange={() =>
                  setSuites((previous) =>
                    previous.includes(suite.id)
                      ? previous.filter((id) => id !== suite.id)
                      : [...previous, suite.id],
                  )
                }
              />
              <span>{suite.dimension}</span>
              <strong>{suite.name}</strong>
              <p>{suite.description}</p>
            </label>
            <div>
              <span>{suite.provenance}</span>
              <button
                className="text-button"
                onClick={() => setInfo(suite)}
                aria-label={`查看 ${suite.name} 测试说明`}
              >
                <BookOpen size={13} />
                说明
              </button>
            </div>
          </article>
        ))}
      </div>
      <div className="benchmark-model-heading">
        <h3>
          选择要测试的模型 <span>{targets.length}</span>
        </h3>
        <div className="search-wrap">
          <Search size={15} />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setLimit(30);
            }}
            placeholder="搜索模型"
            aria-label="搜索评测模型"
          />
        </div>
      </div>
      <div className="benchmark-model-picker">
        {filtered.slice(0, limit).map((model) => (
          <label key={model.id} className={chosen.has(model.id) ? 'selected' : ''}>
            <input
              type="checkbox"
              disabled={busy}
              checked={chosen.has(model.id)}
              onChange={() => toggleModel(model.id)}
              aria-label={`评测 ${model.id}`}
            />
            <span title={model.id}>{model.id}</span>
            {chosen.has(model.id) && <Check size={13} />}
          </label>
        ))}
        {!filtered.length && <p className="muted">没有匹配的模型。</p>}
      </div>
      <div className="benchmark-picker-footer">
        <span>默认仅选第一个模型；可手动增加，并排对照。</span>
        <button
          className="text-button"
          disabled={busy || !chosen.size}
          onClick={() => setChosen(new Set())}
        >
          取消全选
        </button>
        {filtered.length > limit && (
          <button className="text-button" onClick={() => setLimit(limit + 30)}>
            再显示 30 个
          </button>
        )}
      </div>
      <div className="benchmark-budget">
        <div className="benchmark-budget-controls">
          <label>
            测试规模
            <select
              aria-label="评测规模"
              value={preset}
              disabled={busy}
              onChange={(event) => setPreset(event.target.value as BenchmarkPlan['preset'])}
            >
              <option value="quick">经济速测 · 每维 1 题</option>
              <option value="full">扩展小测 · 每维 3 题</option>
            </select>
          </label>
          <label>
            单题输出上限
            <select
              aria-label="单题输出上限"
              value={maxTokens}
              disabled={busy}
              onChange={(event) => setMaxTokens(Number(event.target.value))}
            >
              {[256, 512, 1024].map((n) => (
                <option value={n} key={n}>
                  {n} tokens
                </option>
              ))}
            </select>
          </label>
          <label>
            单题超时
            <select
              aria-label="评测单题超时"
              value={timeoutSeconds}
              disabled={busy}
              onChange={(event) => setTimeoutSeconds(Number(event.target.value))}
            >
              {[30, 60, 120].map((n) => (
                <option value={n} key={n}>
                  {n} 秒
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="benchmark-budget-summary">
          <span>
            本轮 <b>{requests}</b> 次调用 <small>/ 最多 {MAX_BENCHMARK_REQUESTS} 次</small>
          </span>
          <span>
            输出上限合计 <b>{(requests * maxTokens).toLocaleString()}</b> tokens
          </span>
          <span>
            自动重试 <b>0</b> 次 · 最多 <b>2</b> 并发
          </span>
        </div>
        <p>
          {demo
            ? '演示模式不调用 API，不产生费用。'
            : '实际费用由服务商计费，输入与推理 tokens 也可能计费；这里展示请求参数上限，不是费用报价。'}
          较低输出上限可能使推理模型提前结束；失败不会自动追加付费请求。
        </p>
        <details className="benchmark-compatibility">
          <summary>输出参数兼容设置</summary>
          <label>
            服务商要求的输出上限参数
            <select
              aria-label="评测输出上限参数"
              disabled={busy}
              value={tokenParameter}
              onChange={(event) =>
                setTokenParameter(event.target.value as TestSettings['tokenParameter'])
              }
            >
              <option value="max_tokens">max_tokens</option>
              <option value="max_completion_tokens">max_completion_tokens</option>
            </select>
          </label>
          <p>按服务商接口要求选择。参数不兼容时直接显示错误，不会自动重发请求。</p>
        </details>
        {overBudget && (
          <div className="notice error" role="alert">
            本轮需要 {requests} 次调用，超过低开销上限。请减少模型、维度或改用经济速测。
          </div>
        )}
        {!demo && !connection && (
          <button className="button secondary" onClick={onConnect}>
            连接模型服务
          </button>
        )}
        <div className="benchmark-run-actions">
          <span>小样本观察，逐题可核验。</span>
          {runner.record && (
            <button className="button secondary" onClick={() => exportRun(runner.record!, 'json')}>
              <Download size={15} />
              导出报告
            </button>
          )}
          {runner.running ? (
            <button className="button danger" onClick={runner.cancel}>
              <Square size={14} />
              停止评测
            </button>
          ) : (
            <button
              className="button primary"
              disabled={busy || !ready}
              onClick={() =>
                void runner.start(
                  targets,
                  plan,
                  connection || { baseUrl: '', apiKey: '', accessToken: '' },
                  { ...settings, maxTokens, timeoutSeconds, tokenParameter, concurrency: 2 },
                  demo,
                )
              }
            >
              <Play size={15} />
              {demo ? '运行评测演示' : '开始综合评测'}
              <span className="button-count">{requests} 题</span>
            </button>
          )}
        </div>
      </div>
      {runner.error && (
        <div className="notice error" role="alert">
          {runner.error}
        </div>
      )}
      {runner.update.total > 0 && (
        <div className="run-progress">
          <div>
            <span>{runner.running ? '正在逐题评测' : '本轮评测已结束'}</span>
            <span>
              {runner.update.done} / {runner.update.total} 已结束
            </span>
          </div>
          <div className="progress-track">
            <span style={{ width: `${(runner.update.done / runner.update.total) * 100}%` }} />
          </div>
        </div>
      )}
      {runner.activePlan && runner.update.models.length > 0 && (
        <BenchmarkResults
          models={runner.update.models}
          plan={runner.activePlan}
          demo={runner.record?.demo ?? demo}
        />
      )}
      <details className="benchmark-methodology">
        <summary>评测口径与完整基准</summary>
        <p>
          公开样本采用固定题目与零样本直接回答；答案和判分规则只在本地使用，不发送给模型。所有模型使用相同题目、输出上限与调用参数。服务商默认温度与推理策略可能不同，同一模型多次运行也可能不同。本应用不生成统一“智力指数”。
        </p>
        <p>
          MMLU-Pro 使用 validation 小样本；GSM8K、BBH 使用官方题目子集。指令遵循、代码理解、JSON
          和检索为原创速测。代码理解不运行模型代码，也不是代码生成 pass@1。
        </p>
        <div className="external-benchmarks">
          <a href="https://github.com/evalplus/evalplus" target="_blank" rel="noreferrer">
            HumanEval / EvalPlus <span>代码执行基准 · 需隔离运行环境</span>
          </a>
          <a href="https://livecodebench.github.io/" target="_blank" rel="noreferrer">
            LiveCodeBench <span>持续更新的编程基准</span>
          </a>
          <a href="https://www.swebench.com/" target="_blank" rel="noreferrer">
            SWE-bench <span>真实仓库任务 · 需 Agent 和项目环境</span>
          </a>
        </div>
      </details>
      {info && (
        <Modal title={`${info.name} · 测试说明`} onClose={() => setInfo(null)}>
          <p className="inline-note">{info.provenance}</p>
          <p>{info.methodology}</p>
          <p className="benchmark-source">
            题库：{info.cases.length} 道；当前模式使用{' '}
            {plan.cases.filter((x) => x.suiteId === info.id).length || (preset === 'quick' ? 1 : 3)}{' '}
            道。
            {info.source.startsWith('https://') && (
              <a href={info.source} target="_blank" rel="noreferrer">
                查看基准来源
              </a>
            )}
          </p>
          <details className="benchmark-question">
            <summary>预览一道题与判分方式</summary>
            <pre className="code-output">{info.cases[0].prompt}</pre>
            <pre className="code-output">{info.cases[0].expected}</pre>
          </details>
        </Modal>
      )}
    </section>
  );
}
