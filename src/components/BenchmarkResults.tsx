import { useState } from 'react';
import { CheckCircle2, XCircle, Eye, LoaderCircle, Download } from 'lucide-react';
import type {
  BenchmarkCaseResult,
  BenchmarkModelResult,
  BenchmarkPlan,
} from '../../shared/benchmarks';
import type { RunRecord } from '../../shared/types';
import { suiteName } from '../benchmarks/catalog';
import { summarizeModel } from '../benchmarks/scoring';
import { exportRun } from '../lib/history';
import { Modal } from './Modal';

const labels: Record<BenchmarkCaseResult['status'], string> = {
  queued: '待执行',
  running: '回答中',
  passed: '通过',
  failed: '未通过',
  error: '请求失败',
  cancelled: '已取消',
};
const seconds = (ms?: number) => (ms === undefined ? '—' : `${(ms / 1000).toFixed(2)} s`);
export function BenchmarkResults({
  models,
  plan,
  demo,
}: {
  models: BenchmarkModelResult[];
  plan: BenchmarkPlan;
  demo: boolean;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const detail = models.find((x) => x.modelId === chosen);
  return (
    <div className="benchmark-results">
      <div className="benchmark-result-heading">
        <h3>本轮模型对照</h3>
        <span>{demo ? '演示结果 · 不反映模型能力' : '固定小样本 · 非官方榜单成绩'}</span>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>模型</th>
              <th>通过 / 计划题数</th>
              {plan.suiteIds.map((id) => (
                <th key={id}>{suiteName(id)}</th>
              ))}
              <th>平均耗时</th>
              <th>首字中位数</th>
              <th>明细</th>
            </tr>
          </thead>
          <tbody>
            {models.map((model) => {
              const s = summarizeModel(model);
              return (
                <tr key={model.modelId}>
                  <td>
                    <strong className="benchmark-model-name" title={model.modelId}>
                      {model.modelId}
                    </strong>
                    <small className="benchmark-completion">
                      {s.done} / {s.total} 已结束{s.complete ? '' : ' · 未完成'}
                    </small>
                  </td>
                  <td>
                    <span className="benchmark-score">
                      {s.passed}
                      <small> / {s.total}</small>
                    </span>
                    <span className="benchmark-percent">
                      {s.score.toFixed(0)}%{s.complete ? '' : ' · 暂计'}
                    </span>
                  </td>
                  {plan.suiteIds.map((id) => {
                    const cases = model.cases.filter((x) => x.suiteId === id);
                    return (
                      <td key={id} className="tabular">
                        {cases.filter((x) => x.status === 'passed').length} / {cases.length}
                      </td>
                    );
                  })}
                  <td className="tabular">{seconds(s.averageMs)}</td>
                  <td className="tabular">{seconds(s.medianTtftMs)}</td>
                  <td>
                    <button
                      className="text-button"
                      aria-label={`查看 ${model.modelId} 评测明细`}
                      onClick={() => setChosen(model.modelId)}
                    >
                      <Eye size={15} />
                      逐题查看
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="benchmark-footnote">
        分母包含本轮全部计划题目；未通过、接口错误与取消均不计为通过。耗时仅统计收到完整回答的请求。每个维度只有少量题目，不能据此推断模型的整体排名。
      </p>
      {detail && (
        <Modal title={`${detail.modelId} · 逐题明细`} onClose={() => setChosen(null)} wide>
          {demo && <p className="inline-note">此处为预置演示回答，不代表模型真实能力。</p>}
          <div className="benchmark-case-list">
            {detail.cases.map((result, index) => {
              const test = plan.cases.find((x) => x.id === result.caseId);
              if (!test) return null;
              return (
                <details key={result.caseId} className="benchmark-case" open={index === 0}>
                  <summary>
                    <span>
                      <small>{suiteName(test.suiteId)}</small>
                      {test.title}
                    </span>
                    <span className={`case-status ${result.status}`}>
                      {result.status === 'running' ? (
                        <LoaderCircle size={14} className="spin" />
                      ) : result.status === 'passed' ? (
                        <CheckCircle2 size={14} />
                      ) : null}
                      {labels[result.status]}
                    </span>
                  </summary>
                  <div className="benchmark-case-body">
                    <div className="benchmark-case-metrics">
                      <span>耗时 {seconds(result.elapsedMs)}</span>
                      <span>
                        输出 {result.usage?.completionTokens?.toLocaleString() ?? '—'} tokens
                      </span>
                      <span>调用 {result.attempts ?? 0} 次</span>
                    </div>
                    {result.error && <p className="notice error">{result.error}</p>}
                    {result.checks && (
                      <ul className="grading-checks">
                        {result.checks.map((check, i) => (
                          <li key={i} className={check.passed ? 'pass' : 'fail'}>
                            {check.passed ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                            <span>{check.label}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <h4>模型原始回答</h4>
                    <pre className="code-output">{result.output || '尚无回答'}</pre>
                    <details className="benchmark-question">
                      <summary>题目、参考答案与来源</summary>
                      <h4>实际发送的提示词</h4>
                      <pre className="code-output">{test.prompt}</pre>
                      <h4>参考答案 / 可验证约束</h4>
                      <pre className="code-output">{test.expected}</pre>
                      <p>来源 ID：{test.sourceId}</p>
                      <p>
                        {test.source.startsWith('https://') ? (
                          <a href={test.source} target="_blank" rel="noreferrer">
                            查看公开数据源
                          </a>
                        ) : (
                          test.source
                        )}
                      </p>
                    </details>
                  </div>
                </details>
              );
            })}
          </div>
        </Modal>
      )}
    </div>
  );
}
export function BenchmarkReportModal({
  record,
  onClose,
}: {
  record: RunRecord;
  onClose: () => void;
}) {
  const benchmark = record.benchmark!;
  return (
    <Modal title={`${record.demo ? '演示 · ' : ''}综合能力评测报告`} onClose={onClose} wide>
      <div className="report-summary">
        <p>
          {record.endpoint}
          <br />
          <span>
            {benchmark.plan.version} · {benchmark.plan.preset === 'quick' ? '经济速测' : '扩展小测'}{' '}
            · {benchmark.complete ? '已结束' : '部分完成'}
            <br />
            每题上限 {record.settings.maxTokens} tokens · 自动重试 {record.settings.retries} 次
          </span>
        </p>
        <div>
          <button className="button secondary small" onClick={() => exportRun(record, 'csv')}>
            导出 CSV
          </button>
          <button className="button primary small" onClick={() => exportRun(record, 'json')}>
            <Download size={15} />
            导出 JSON
          </button>
        </div>
      </div>
      <BenchmarkResults models={benchmark.models} plan={benchmark.plan} demo={record.demo} />
    </Modal>
  );
}
