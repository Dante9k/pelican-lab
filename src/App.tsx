import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Bird,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Command,
  Eye,
  EyeOff,
  Globe2,
  History,
  Image,
  Layers3,
  LayoutGrid,
  List,
  LoaderCircle,
  LockKeyhole,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Unplug,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  Connection,
  ModelInfo,
  ModelStatus,
  RunRecord,
  TestResult,
  TestSettings,
} from '../shared/types';
import { DEFAULT_PROMPT, DEFAULT_SETTINGS } from '../shared/types';
import { fetchModels } from './lib/api';
import { DEMO_MODELS, pelicanSvg } from './lib/demo';
import { clearHistory, exportRun, getHistory, saveRun } from './lib/history';
import { svgDataUrl } from './lib/svg';
import { useRunner } from './hooks/useRunner';
import { Modal } from './components/Modal';
import { ResultDetail } from './components/ResultDetail';
import { ExperimentHero } from './components/ExperimentHero';
import { BenchmarkStudio } from './components/BenchmarkStudio';
import { BenchmarkReportModal } from './components/BenchmarkResults';
import { useBenchmarkRunner } from './hooks/useBenchmarkRunner';

type View = 'console' | 'gallery' | 'history' | 'benchmark';
const statusNames: Record<ModelStatus, string> = {
  idle: '待测试',
  queued: '排队中',
  running: '生成中',
  success: '生成成功',
  invalid: 'SVG 无效',
  error: '请求失败',
  cancelled: '已取消',
};
const time = (ms?: number) => (ms == null ? '—' : `${(ms / 1000).toFixed(2)} s`);
const date = (value: string) =>
  new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
const ownerColor = (owner: string) => {
  const value = owner.toLowerCase();
  return value.includes('openai')
    ? 'green'
    : value.includes('anthropic')
      ? 'clay'
      : value.includes('google')
        ? 'blue'
        : value.includes('deepseek')
          ? 'sky'
          : 'purple';
};
function Status({ status }: { status: ModelStatus }) {
  return (
    <span className={`status ${status}`}>
      {status === 'running' ? (
        <LoaderCircle size={13} className="spin" />
      ) : status === 'success' ? (
        <CheckCircle2 size={13} />
      ) : status === 'error' || status === 'invalid' ? (
        <XCircle size={13} />
      ) : (
        <span className="status-dot" />
      )}
      {statusNames[status]}
    </span>
  );
}

export function App() {
  const [view, setView] = useState<View>('gallery');
  const [connection, setConnection] = useState<Connection>({
    baseUrl: '',
    apiKey: '',
    accessToken: '',
  });
  const [connected, setConnected] = useState<Connection | null>(null);
  const [models, setModels] = useState<ModelInfo[]>(DEMO_MODELS);
  const [selected, setSelected] = useState<Set<string>>(
    new Set(DEMO_MODELS.map((model) => model.id)),
  );
  const [demo, setDemo] = useState(true);
  const [settings, setSettings] = useState<TestSettings>({ ...DEFAULT_SETTINGS });
  const [connecting, setConnecting] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [toast, setToast] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [history, setHistory] = useState<RunRecord[]>([]);
  const [lastReport, setLastReport] = useState<RunRecord | null>(null);
  const [detail, setDetail] = useState<{ result: TestResult; demo: boolean } | null>(null);
  const [report, setReport] = useState<RunRecord | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const connectionRef = useRef<HTMLInputElement>(null);
  const discoverController = useRef<AbortController | null>(null);
  const persistRun = async (record: RunRecord) => {
    if (!record.benchmark) setLastReport(record);
    try {
      await saveRun(record);
      setHistory(await getHistory());
      setToast('本轮测试已结束，报告已保存到本机。');
    } catch {
      setToast('测试已结束，但本机存储不可用。请及时导出本轮报告。');
    }
  };
  const runner = useRunner(persistRun);
  const benchmarkRunner = useBenchmarkRunner(persistRun);
  const busy = runner.running || benchmarkRunner.running || connecting;
  useEffect(() => {
    void getHistory()
      .then(setHistory)
      .catch(() => {});
    const abort = new AbortController();
    void fetch('/api/health', { signal: abort.signal })
      .then((r) => r.json())
      .then((data) => setAuthRequired(data.authenticationRequired))
      .catch(() => {});
    return () => {
      abort.abort();
      discoverController.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    setPage(1);
  }, [search, filter, models]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.key === '/' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const values = Object.values(runner.results);
  const completed = values.filter(
    (result) =>
      result.status === 'success' || result.status === 'invalid' || result.status === 'error',
  );
  const succeeded = values.filter((result) => result.status === 'success');
  const timed = completed.filter((result) => result.elapsedMs != null);
  const avg = timed.length
    ? timed.reduce((sum, result) => sum + (result.elapsedMs || 0), 0) / timed.length
    : undefined;
  const filtered = useMemo(
    () =>
      models.filter(
        (model) =>
          `${model.id} ${model.ownedBy}`.toLowerCase().includes(search.toLowerCase()) &&
          (filter === 'all' ||
            (filter === 'failed'
              ? ['error', 'invalid'].includes(runner.results[model.id]?.status)
              : (runner.results[model.id]?.status || 'idle') === filter)),
      ),
    [models, search, filter, runner.results],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pageCount);
  const pageModels = filtered.slice((currentPage - 1) * 20, currentPage * 20);
  const allVisibleSelected =
    pageModels.length > 0 && pageModels.every((model) => selected.has(model.id));
  const hasSelection = selected.size > 0;
  const toggleModel = (id: string) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const setConnectionField = (field: keyof Connection, value: string) => {
    setConnection((previous) => ({ ...previous, [field]: value }));
    if (connected) setConnected(null);
  };
  const updateNumber = (
    field: 'concurrency' | 'timeoutSeconds' | 'retries' | 'maxTokens',
    value: string,
  ) => setSettings((previous) => ({ ...previous, [field]: Number(value) }));
  const connect = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setConnecting(true);
    setNotice(null);
    const abort = new AbortController();
    discoverController.current = abort;
    const timeout = setTimeout(() => abort.abort(), 25000);
    try {
      const response = await fetchModels(connection, abort.signal);
      const actual = { ...connection, baseUrl: response.baseUrl };
      setConnection(actual);
      setConnected(actual);
      setModels(response.models);
      setSelected(new Set(response.models.map((model) => model.id)));
      setDemo(false);
      runner.reset();
      benchmarkRunner.reset();
      setLastReport(null);
      setSearch('');
      setFilter('all');
      setNotice({
        kind: 'success',
        text: `连接成功，发现 ${response.models.length} 个模型。列表可见不代表推理可用，运行测试后将显示实际结果。`,
      });
    } catch (error) {
      setNotice({
        kind: 'error',
        text: abort.signal.aborted
          ? '连接超时或已取消，请检查 API 地址。'
          : error instanceof Error
            ? error.message
            : '连接失败。',
      });
    } finally {
      clearTimeout(timeout);
      setConnecting(false);
      discoverController.current = null;
    }
  };
  const loadDemo = () => {
    if (busy) return;
    setDemo(true);
    setModels(DEMO_MODELS);
    setSelected(new Set(DEMO_MODELS.map((model) => model.id)));
    runner.reset();
    benchmarkRunner.reset();
    setLastReport(null);
    setConnected(null);
    setNotice(null);
    setSearch('');
    setFilter('all');
    setView('gallery');
  };
  const start = (ids?: string[]) => {
    if (!demo && !connected) {
      setNotice({ kind: 'error', text: '连接参数已变更，请先获取模型。' });
      openConnection();
      return;
    }
    if (!settings.prompt.trim()) {
      setAdvanced(true);
      setNotice({ kind: 'error', text: '请填写测试提示词。' });
      return;
    }
    const targets = models.filter((model) =>
      ids ? ids.includes(model.id) : selected.has(model.id),
    );
    setNotice(null);
    void runner.start(targets, connected || connection, settings, demo);
  };
  const nav = (next: View) => {
    setView(next);
  };
  const openConnection = () => {
    if (view === 'history') setView('gallery');
    setConnectionOpen(true);
    requestAnimationFrame(() => connectionRef.current?.focus());
  };
  const chooseAllVisible = () =>
    setSelected((previous) => {
      const next = new Set(previous);
      pageModels.forEach((model) =>
        allVisibleSelected ? next.delete(model.id) : next.add(model.id),
      );
      return next;
    });

  return (
    <div className="app-shell">
      <div className="main-shell">
        <header className="site-header">
          <a
            href="#"
            className="brand"
            onClick={(event) => {
              event.preventDefault();
              nav('gallery');
            }}
          >
            <Bird size={30} strokeWidth={1.4} />
            <span>
              pelican<span className="brand-period">.</span>
              <small>创 想 实 验 室</small>
            </span>
          </a>
          <nav className="main-nav" aria-label="主导航">
            <button
              className={view === 'gallery' || view === 'console' ? 'active' : ''}
              aria-current={view === 'gallery' || view === 'console' ? 'page' : undefined}
              onClick={() => nav('gallery')}
            >
              实验场
            </button>
            <button
              className={view === 'benchmark' ? 'active' : ''}
              aria-current={view === 'benchmark' ? 'page' : undefined}
              onClick={() => nav('benchmark')}
            >
              能力评测
            </button>
            <button
              className={view === 'history' ? 'active' : ''}
              aria-current={view === 'history' ? 'page' : undefined}
              onClick={() => nav('history')}
            >
              测试记录{history.length > 0 && <sup>{history.length}</sup>}
            </button>
            <button onClick={() => setHelp(true)}>关于实验</button>
          </nav>
          <button
            className="connection-trigger"
            aria-expanded={connectionOpen && view !== 'history'}
            onClick={openConnection}
          >
            <span className={connected && !demo ? 'connection-dot connected' : 'connection-dot'} />
            {connected && !demo ? '管理连接' : '连接模型'}
            <Plus size={17} />
          </button>
        </header>
        <main>
          {view === 'benchmark' ? (
            <section className="benchmark-intro">
              <span className="eyebrow">A FEW QUESTIONS. A CLEARER PICTURE.</span>
              <h1>
                让能力，<em>有据可循。</em>
              </h1>
              <p>少一点开销，多一点了解。用同一组题，观察模型的不同表现。</p>
              <span>经济速测 / 默认 1 个模型 × 5 道题</span>
            </section>
          ) : view !== 'history' ? (
            <ExperimentHero running={runner.running} />
          ) : (
            <section className="archive-heading">
              <span className="eyebrow">THE EXPERIMENT ARCHIVE</span>
              <h1>
                每一次想象，<em>都有迹可循。</em>
              </h1>
              <p>存于本机的实验记录。回看作品，继续发现。</p>
              <button className="text-button" onClick={() => nav('gallery')}>
                回到实验场
              </button>
            </section>
          )}
          {view !== 'history' && (
            <>
              {view !== 'benchmark' && (
                <div className="experiment-brief">
                  <span className="brief-label">本次命题</span>
                  <p>
                    {settings.prompt === DEFAULT_PROMPT
                      ? 'A pelican riding a bicycle'
                      : 'Your own experiment'}
                    <span>
                      {settings.prompt === DEFAULT_PROMPT
                        ? '用 SVG 画一只骑自行车的鹈鹕'
                        : '正在使用自定义提示词'}
                    </span>
                  </p>
                  <button
                    className="text-button"
                    aria-expanded={advanced}
                    onClick={() => setAdvanced(!advanced)}
                  >
                    <Settings2 size={16} />
                    {advanced ? '收起配置' : '编辑命题'}
                  </button>
                </div>
              )}
              <section className="connection-card">
                <div className="connection-main" hidden={!connectionOpen}>
                  <div className="section-title">
                    <span className="section-icon">
                      <Unplug size={19} />
                    </span>
                    <div>
                      <h2>连接模型服务</h2>
                      <p>兼容 OpenAI 格式的 API 服务</p>
                    </div>
                    <button
                      className="icon-button"
                      aria-label="收起连接配置"
                      onClick={() => setConnectionOpen(false)}
                    >
                      <X size={19} />
                    </button>
                  </div>
                  <form onSubmit={connect}>
                    <div className="connection-fields">
                      <label className="field">
                        <span>
                          API 地址 <span className="required">*</span>
                        </span>
                        <div className="input-wrap">
                          <Globe2 size={16} />
                          <input
                            ref={connectionRef}
                            type="url"
                            placeholder="https://api.example.com/v1"
                            required
                            value={connection.baseUrl}
                            disabled={busy}
                            onChange={(event) => setConnectionField('baseUrl', event.target.value)}
                            autoComplete="off"
                            spellCheck={false}
                          />
                        </div>
                      </label>
                      <label className="field">
                        <span>
                          API Key <span className="label-meta">仅当前会话</span>
                        </span>
                        <div className="input-wrap">
                          <LockKeyhole size={16} />
                          <input
                            aria-label="API Key"
                            type={showKey ? 'text' : 'password'}
                            placeholder="sk-…"
                            value={connection.apiKey}
                            disabled={busy}
                            onChange={(event) => setConnectionField('apiKey', event.target.value)}
                            autoComplete="off"
                            spellCheck={false}
                          />
                          <button
                            type="button"
                            className="input-action"
                            aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                            onClick={() => setShowKey(!showKey)}
                          >
                            {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </label>
                    </div>
                    {authRequired && (
                      <label className="field access-field">
                        <span>工作区访问口令</span>
                        <input
                          type="password"
                          value={connection.accessToken}
                          disabled={busy}
                          onChange={(event) =>
                            setConnectionField('accessToken', event.target.value)
                          }
                          placeholder="部署时设置的访问口令"
                          autoComplete="off"
                        />
                      </label>
                    )}
                    <div className="connection-actions">
                      <span>
                        <ShieldCheck size={14} />
                        密钥不落盘，不进入测试报告
                      </span>
                      <button
                        type="submit"
                        className="button primary"
                        disabled={busy || !connection.baseUrl}
                      >
                        {connecting ? (
                          <LoaderCircle size={16} className="spin" />
                        ) : (
                          <RefreshCw size={15} />
                        )}
                        {connecting ? '正在发现模型…' : '获取模型'}
                      </button>
                    </div>
                  </form>
                </div>
                {view !== 'benchmark' && (
                  <div className="settings-strip">
                    <div className="setting-summary">
                      <SlidersHorizontal size={16} />
                      <span>测试配置</span>
                    </div>
                    <label>
                      并发数
                      <select
                        aria-label="并发数"
                        disabled={busy}
                        value={settings.concurrency}
                        onChange={(event) => updateNumber('concurrency', event.target.value)}
                      >
                        {[1, 2, 3, 4, 6, 8, 12].map((n) => (
                          <option key={n} value={n}>
                            {n} 个
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      超时
                      <select
                        aria-label="超时时间"
                        disabled={busy}
                        value={settings.timeoutSeconds}
                        onChange={(event) => updateNumber('timeoutSeconds', event.target.value)}
                      >
                        {[30, 60, 120, 180, 300].map((n) => (
                          <option key={n} value={n}>
                            {n} 秒
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      重试
                      <select
                        aria-label="失败重试次数"
                        disabled={busy}
                        value={settings.retries}
                        onChange={(event) => updateNumber('retries', event.target.value)}
                      >
                        {[0, 1, 2, 3].map((n) => (
                          <option key={n} value={n}>
                            {n} 次
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className={`text-button advanced-toggle ${advanced ? 'expanded' : ''}`}
                      aria-expanded={advanced}
                      onClick={() => setAdvanced(!advanced)}
                    >
                      <Settings2 size={15} />
                      提示词与高级配置
                      <ChevronDown size={14} />
                    </button>
                  </div>
                )}
                {advanced && view !== 'benchmark' && (
                  <div className="advanced-panel">
                    <div className="field">
                      <span>
                        <label htmlFor="test-prompt">统一测试提示词</label>
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() =>
                            setSettings((previous) => ({ ...previous, prompt: DEFAULT_PROMPT }))
                          }
                        >
                          恢复默认
                        </button>
                      </span>
                      <textarea
                        id="test-prompt"
                        rows={4}
                        maxLength={12000}
                        disabled={busy}
                        value={settings.prompt}
                        onChange={(event) =>
                          setSettings((previous) => ({ ...previous, prompt: event.target.value }))
                        }
                      />
                    </div>
                    <div className="advanced-options">
                      <label className="field">
                        <span>最大输出 tokens</span>
                        <select
                          disabled={busy}
                          value={settings.maxTokens}
                          onChange={(event) => updateNumber('maxTokens', event.target.value)}
                        >
                          {[1024, 2048, 4096, 8192, 16384, 32768].map((n) => (
                            <option value={n} key={n}>
                              {n.toLocaleString()}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>输出上限参数</span>
                        <select
                          disabled={busy}
                          value={settings.tokenParameter}
                          onChange={(event) =>
                            setSettings((previous) => ({
                              ...previous,
                              tokenParameter: event.target.value as TestSettings['tokenParameter'],
                            }))
                          }
                        >
                          <option value="max_tokens">max_tokens · 通用兼容</option>
                          <option value="max_completion_tokens">
                            max_completion_tokens · 推理模型
                          </option>
                        </select>
                      </label>
                      <p>
                        实际请求会消耗服务商额度。重试只用于限流和服务端错误，已产生输出的请求不自动重试。
                      </p>
                    </div>
                  </div>
                )}
              </section>
              {notice && (
                <div className={`notice ${notice.kind}`} role="status">
                  {notice.kind === 'error' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
                  <span>{notice.text}</span>
                  <button
                    className="icon-button"
                    aria-label="关闭提示"
                    onClick={() => setNotice(null)}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {view !== 'benchmark' && (
                <div className="experiment-stats" aria-label="测试统计">
                  <span>
                    <b>{models.length}</b> 个{demo ? '示例' : ''}模型
                  </span>
                  <span>
                    <b>{succeeded.length}</b> 幅有效作品
                  </span>
                  <span>
                    平均耗时 <b>{time(avg)}</b>
                  </span>
                  <span>
                    SVG 有效率{' '}
                    <b>
                      {completed.length
                        ? Math.round((succeeded.length / completed.length) * 100) + '%'
                        : '—'}
                    </b>
                  </span>
                  <span className="stats-mode">
                    {demo ? 'DEMO WORKSPACE' : connected ? 'API CONNECTED' : 'AWAITING CONNECTION'}
                  </span>
                </div>
              )}
            </>
          )}
          <div hidden={view !== 'benchmark'}>
            <BenchmarkStudio
              models={models}
              connection={connected}
              settings={settings}
              demo={demo}
              busy={busy}
              runner={benchmarkRunner}
              onConnect={openConnection}
            />
          </div>
          {view !== 'history' && view !== 'benchmark' && (
            <section className="model-panel" aria-label="模型与作品">
              <div className="collection-heading">
                <div>
                  <span className="eyebrow">THE COLLECTION</span>
                  <h2>
                    看看，谁的想象力在发光<span>。</span>
                  </h2>
                </div>
                <button className="text-button" disabled={busy} onClick={loadDemo}>
                  <RefreshCw size={14} />
                  重置演示
                </button>
              </div>
              <div className="panel-heading">
                <div className="panel-tabs">
                  <button
                    className={view === 'console' ? 'active' : ''}
                    onClick={() => setView('console')}
                  >
                    <List size={17} />
                    模型列表<span>{models.length}</span>
                  </button>
                  <button
                    className={view === 'gallery' ? 'active' : ''}
                    onClick={() => setView('gallery')}
                  >
                    <LayoutGrid size={16} />
                    作品画廊<span>{succeeded.length}</span>
                  </button>
                </div>
                <div className="panel-actions">
                  {lastReport && (
                    <button
                      className="button secondary small"
                      onClick={() => exportRun(lastReport, 'json')}
                    >
                      <ArrowDownToLine size={15} />
                      导出报告
                    </button>
                  )}
                  {runner.running ? (
                    <button className="button danger small" onClick={runner.cancel}>
                      <Square size={13} />
                      停止测试
                    </button>
                  ) : (
                    <button
                      className="button primary small"
                      disabled={!hasSelection || connecting || (!demo && !connected)}
                      onClick={() => start()}
                    >
                      <Play size={14} fill="currentColor" />
                      {demo ? '运行演示测试' : '批量鹈鹕测试'}
                      <span className="button-count">{selected.size}</span>
                    </button>
                  )}
                </div>
              </div>
              {demo && (
                <div className="demo-note">
                  <Sparkles size={14} />
                  <span>当前为演示模式，模型名称与作品仅用于体验，不调用真实 API。</span>
                  <button
                    disabled={busy}
                    onClick={() => {
                      openConnection();
                    }}
                  >
                    连接我的 API
                  </button>
                </div>
              )}
              {runner.progress.total > 0 && (
                <div className={`run-progress ${runner.running ? 'is-running' : ''}`}>
                  <div>
                    <span>
                      {runner.running ? (
                        <LoaderCircle size={15} className="spin" />
                      ) : (
                        <Check size={15} />
                      )}
                      {runner.running ? '批量测试进行中' : '本轮测试已结束'}
                    </span>
                    <span>
                      {runner.progress.done} / {runner.progress.total}
                      <small>已执行</small>
                    </span>
                  </div>
                  <div className="progress-track">
                    <span
                      style={{ width: `${(runner.progress.done / runner.progress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}
              <div className="table-toolbar">
                <div className="search-wrap">
                  <Search size={16} />
                  <input
                    ref={searchRef}
                    value={search}
                    placeholder="搜索模型名称、提供商…"
                    onChange={(event) => setSearch(event.target.value)}
                    aria-label="搜索模型"
                  />
                  <kbd>/</kbd>
                </div>
                <div className="filter-wrap">
                  <SlidersHorizontal size={15} />
                  <select
                    value={filter}
                    aria-label="筛选模型状态"
                    onChange={(event) => setFilter(event.target.value)}
                  >
                    <option value="all">全部状态</option>
                    <option value="idle">待测试</option>
                    <option value="running">生成中</option>
                    <option value="success">生成成功</option>
                    <option value="failed">失败 / 无效</option>
                    <option value="cancelled">已取消</option>
                  </select>
                </div>
                <span className="selected-count">
                  已选择 <b>{selected.size}</b> 个
                </span>
                {values.some((result) => ['error', 'invalid'].includes(result.status)) && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() =>
                      start(
                        values
                          .filter((result) => ['error', 'invalid'].includes(result.status))
                          .map((result) => result.modelId),
                      )
                    }
                  >
                    <RefreshCw size={13} />
                    重试失败项
                  </button>
                )}
              </div>
              {view === 'console' ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th className="checkbox-cell">
                          <input
                            type="checkbox"
                            aria-label="选择当前页全部模型"
                            checked={allVisibleSelected}
                            disabled={busy || !pageModels.length}
                            onChange={chooseAllVisible}
                          />
                        </th>
                        <th>模型名称</th>
                        <th>提供商</th>
                        <th>测试状态</th>
                        <th>响应耗时</th>
                        <th>输出 tokens</th>
                        <th className="align-right">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageModels.map((model) => {
                        const result = runner.results[model.id];
                        return (
                          <tr
                            key={model.id}
                            className={result?.status === 'running' ? 'running-row' : ''}
                          >
                            <td className="checkbox-cell">
                              <input
                                type="checkbox"
                                aria-label={`选择 ${model.id}`}
                                checked={selected.has(model.id)}
                                disabled={busy}
                                onChange={() => toggleModel(model.id)}
                              />
                            </td>
                            <td>
                              <div className="model-name">
                                <span className={`model-icon ${ownerColor(model.ownedBy)}`}>
                                  {model.ownedBy.toLowerCase().includes('openai') ? (
                                    <Command size={18} />
                                  ) : model.ownedBy.toLowerCase().includes('anthropic') ? (
                                    <Sparkles size={18} />
                                  ) : model.ownedBy.toLowerCase().includes('google') ? (
                                    <Plus size={22} />
                                  ) : model.ownedBy.toLowerCase().includes('deepseek') ? (
                                    <Zap size={18} />
                                  ) : (
                                    <Layers3 size={18} />
                                  )}
                                </span>
                                <div>
                                  <strong title={model.id}>{model.id}</strong>
                                  <small>
                                    {demo
                                      ? '示例模型'
                                      : model.created
                                        ? `创建于 ${new Date(model.created * 1000).toLocaleDateString('zh-CN')}`
                                        : 'Chat Completions 兼容性待测试'}
                                  </small>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="provider">{model.ownedBy}</span>
                            </td>
                            <td title={result?.error}>
                              <Status status={result?.status || 'idle'} />
                            </td>
                            <td className="tabular">{time(result?.elapsedMs)}</td>
                            <td className="tabular muted">
                              {result?.usage?.completionTokens?.toLocaleString() ?? '—'}
                            </td>
                            <td className="align-right">
                              {result && result.status !== 'queued' ? (
                                <button
                                  className="text-button"
                                  onClick={() => setDetail({ result, demo })}
                                >
                                  {result.svg ? <Image size={14} /> : <Terminal size={14} />}
                                  {result.svg ? '查看作品' : '查看详情'}
                                </button>
                              ) : (
                                <button
                                  className="text-button"
                                  disabled={busy || (!demo && !connected)}
                                  onClick={() => start([model.id])}
                                >
                                  <Play size={13} />
                                  测试
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!pageModels.length && (
                    <div className="empty-state">
                      <Search size={30} />
                      <h3>{models.length ? '没有匹配的模型' : '尚未发现模型'}</h3>
                      <p>
                        {models.length
                          ? '调整搜索内容或状态筛选后再试试。'
                          : '输入 API 地址和密钥，获取你的模型列表。'}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="gallery-grid">
                  {pageModels.map((model, index) => {
                    const result = runner.results[model.id];
                    const preview = result?.svg || (demo && !result ? pelicanSvg(index) : null);
                    return (
                      <article
                        className={
                          'gallery-card ' + (result?.status === 'running' ? 'generating' : '')
                        }
                        key={model.id}
                      >
                        <label className="art-selection">
                          <input
                            type="checkbox"
                            aria-label={'选择 ' + model.id}
                            checked={selected.has(model.id)}
                            disabled={busy}
                            onChange={() => toggleModel(model.id)}
                          />
                          <span className="sr-only">选择模型</span>
                        </label>
                        <button
                          className="artwork-button"
                          disabled={!result && (busy || (!demo && !connected))}
                          aria-label={
                            result ? '查看 ' + model.id + ' 的作品与详情' : '测试 ' + model.id
                          }
                          onClick={() => (result ? setDetail({ result, demo }) : start([model.id]))}
                        >
                          <div className={'gallery-image palette-' + (index % 4)}>
                            {preview ? (
                              <img
                                src={svgDataUrl(preview)}
                                alt={
                                  result?.svg ? model.id + ' 生成的作品' : '预置鹈鹕插画，仅作示意'
                                }
                                loading="lazy"
                              />
                            ) : (
                              <div className="art-awaiting">
                                <span>&lt;svg&gt;</span>
                                {result?.status === 'running' ? (
                                  <LoaderCircle size={36} className="spin" />
                                ) : (
                                  <Bird size={44} strokeWidth={1} />
                                )}
                                <p>
                                  {result?.status === 'running'
                                    ? '想象正在发生'
                                    : result?.status === 'error' || result?.status === 'invalid'
                                      ? '这次创作遇到了问题'
                                      : result?.status === 'queued'
                                        ? '即将出发'
                                        : '等待一场想象'}
                                </p>
                                <span>&lt;/svg&gt;</span>
                              </div>
                            )}
                            {!result && demo && (
                              <span className="sample-label">预置示意 · 尚未测试</span>
                            )}
                            <span className="artwork-hover">
                              {result ? <Eye size={18} /> : <Play size={18} />}
                              {result ? '查看作品与详情' : '让它画一只'}
                            </span>
                          </div>
                          <div className="gallery-meta">
                            <span className="gallery-provider">{model.ownedBy}</span>
                            <strong>{model.id}</strong>
                            <div>
                              <Status status={result?.status || 'idle'} />
                              <span>{time(result?.elapsedMs)}</span>
                            </div>
                          </div>
                        </button>
                      </article>
                    );
                  })}
                  {!pageModels.length && (
                    <div className="empty-state gallery-empty">
                      <Search size={30} />
                      <h3>{models.length ? '没有匹配的模型' : '等待第一位创作者'}</h3>
                      <p>
                        {models.length
                          ? '换个关键词，或调整状态筛选。'
                          : '连接 API，发现你的模型。'}
                      </p>
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={
                          models.length
                            ? () => {
                                setSearch('');
                                setFilter('all');
                              }
                            : openConnection
                        }
                      >
                        {models.length ? '重置筛选' : '连接模型'}
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="table-footer">
                <span>
                  共 {filtered.length} 个模型<span className="footer-dot">·</span>
                  {demo ? '演示数据' : '列表来自 /models'}
                </span>
                <div>
                  <button
                    className="text-button"
                    disabled={busy || !filtered.length}
                    onClick={() => setSelected(new Set(filtered.map((model) => model.id)))}
                  >
                    选择筛选结果
                  </button>
                  <span className="pagination-label">
                    {currentPage} / {pageCount}
                  </span>
                  <button
                    className="icon-button"
                    aria-label="上一页"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="下一页"
                    disabled={currentPage >= pageCount}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </section>
          )}
          {view === 'history' && (
            <section className="history-panel">
              <div className="history-heading">
                <h2>
                  测试记录 <span>{history.length}</span>
                </h2>
                <button
                  className="button secondary small"
                  disabled={!history.length || busy}
                  onClick={() => setConfirmClear(true)}
                >
                  <Trash2 size={15} />
                  清空记录
                </button>
              </div>
              {history.length ? (
                history.map((item) => (
                  <article className="history-row" key={item.id}>
                    <span className="history-icon">
                      <History size={21} />
                    </span>
                    <div>
                      <h3>
                        {item.demo ? '演示 · ' : ''}
                        {item.benchmark ? '综合能力评测' : '鹈鹕批量测试'}{' '}
                        <span>{item.results.length} 个模型</span>
                      </h3>
                      <p>
                        {date(item.startedAt)}
                        <span>·</span>
                        {item.endpoint}
                      </p>
                    </div>
                    <span className="history-success">
                      {item.benchmark
                        ? `${item.benchmark.models.flatMap((model) => model.cases).filter((test) => test.status === 'passed').length} 题通过`
                        : `${item.results.filter((result) => result.status === 'success').length} 个成功`}
                    </span>
                    <button className="button secondary small" onClick={() => setReport(item)}>
                      查看报告
                    </button>
                  </article>
                ))
              ) : (
                <div className="empty-state">
                  <History size={34} />
                  <h3>还没有测试记录</h3>
                  <p>完成一轮测试后，报告会自动保存在这里。</p>
                  <button className="button primary" onClick={() => setView('console')}>
                    开始探索
                  </button>
                </div>
              )}
            </section>
          )}
          <footer className="page-footer">
            <span className="footer-wordmark">
              pelican.<small>A LITTLE CURIOSITY GOES A LONG WAY.</small>
            </span>
            <span>
              <ShieldCheck size={14} />
              密钥仅用于当前连接<span className="footer-dot">·</span>报告存于本机
            </span>
          </footer>
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {toast}
          <button className="icon-button" aria-label="关闭通知" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {detail && (
        <ResultDetail
          result={
            runner.running && runner.results[detail.result.modelId] && !report
              ? runner.results[detail.result.modelId]
              : detail.result
          }
          demo={detail.demo}
          onClose={() => setDetail(null)}
        />
      )}
      {help && (
        <Modal title="开始你的鹈鹕测试" onClose={() => setHelp(false)}>
          <div className="help-intro">
            <Bird size={30} />
            <p>
              同一段提示词，让不同模型画出一只骑自行车的鹈鹕，直观观察它们的构图、细节和指令遵循能力。
            </p>
          </div>
          <ol className="help-steps">
            <li>
              <strong>连接服务</strong>
              <p>
                填写支持 OpenAI Chat Completions 的 API 基础地址与密钥；可以使用 /v1
                或服务商提供的自定义前缀。
              </p>
            </li>
            <li>
              <strong>选择模型，开始测试</strong>
              <p>按名称或提供商搜索，设置并发与超时。运行真实测试会消耗对应服务的 API 额度。</p>
            </li>
            <li>
              <strong>对比作品，保留结果</strong>
              <p>
                查看 SVG 与原始输出，导出 JSON 或 CSV。SVG
                有效并不等于画得好；本工具不自动给艺术质量打分。
              </p>
            </li>
          </ol>
          <div className="help-note">
            <LockKeyhole size={18} />
            <p>
              API Key 与工作区口令仅保留在页面内存中，刷新即清除。历史记录最多保留最近 30
              轮，存于当前浏览器。
            </p>
          </div>
          <p className="help-links">
            测试灵感：
            <a
              href="https://simonwillison.net/tags/pelican-riding-a-bicycle/"
              target="_blank"
              rel="noreferrer"
            >
              Simon Willison 的鹈鹕实验
            </a>
            。当前支持 Chat Completions 文本模型；图像、嵌入和仅支持其他协议的模型可能测试失败。
          </p>
        </Modal>
      )}
      {report?.benchmark && (
        <BenchmarkReportModal record={report} onClose={() => setReport(null)} />
      )}
      {report && !report.benchmark && (
        <Modal
          title={`${report.demo ? '演示' : '批量'}测试报告 · ${date(report.startedAt)}`}
          onClose={() => setReport(null)}
          wide
        >
          <div className="report-summary">
            <p>
              {report.endpoint}
              <br />
              <span>
                并发 {report.settings.concurrency} · 超时 {report.settings.timeoutSeconds}s ·{' '}
                {report.results.length} 个模型
              </span>
            </p>
            <div>
              <button className="button secondary small" onClick={() => exportRun(report, 'csv')}>
                导出 CSV
              </button>
              <button className="button primary small" onClick={() => exportRun(report, 'json')}>
                <ArrowDownToLine size={15} />
                导出 JSON
              </button>
            </div>
          </div>
          <div className="report-results">
            {report.results.map((result) => (
              <button key={result.modelId} onClick={() => setDetail({ result, demo: report.demo })}>
                <span>{result.modelId}</span>
                <Status status={result.status} />
                <span>{time(result.elapsedMs)}</span>
                <Eye size={16} />
              </button>
            ))}
          </div>
          <details className="report-prompt">
            <summary>查看本轮提示词</summary>
            <pre>{report.settings.prompt}</pre>
          </details>
        </Modal>
      )}
      {confirmClear && (
        <Modal title="清空本机测试记录？" onClose={() => setConfirmClear(false)}>
          <p>将删除当前浏览器保存的 {history.length} 份报告，已下载的文件不受影响。</p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setConfirmClear(false)}>
              保留记录
            </button>
            <button
              className="button danger"
              onClick={() => {
                void clearHistory()
                  .then(() => {
                    setHistory([]);
                    setConfirmClear(false);
                    setToast('本机测试记录已清空。');
                  })
                  .catch(() => setToast('删除失败，请重试。'));
              }}
            >
              确认清空
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
