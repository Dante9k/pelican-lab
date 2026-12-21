import type {
  BenchmarkCase,
  BenchmarkCaseResult,
  BenchmarkModelResult,
  CheckRule,
} from '../../shared/benchmarks';

/** Only an explicit final line or a standalone answer is accepted; guessing in prose cannot pass. */
export function finalAnswer(output: string): string {
  const text = output.trim();
  const last = text.split(/\r?\n/).at(-1) ?? '';
  const match = /^(?:FINAL(?: ANSWER)?|ANSWER|最终答案|答案)\s*[:：]\s*(.+)$/i.exec(last.trim());
  return (match ? match[1] : text).trim().replace(/^\(([A-J])\)$/i, '$1');
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
function numeric(value: string): number | undefined {
  const text = value.trim();
  if (!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(text)) return;
  const number = Number(text.replaceAll(',', ''));
  return Number.isFinite(number) ? number : undefined;
}
function check(rule: CheckRule, output: string): { label: string; passed: boolean } {
  const text = output.trim();
  const answer = finalAnswer(output);
  switch (rule.kind) {
    case 'exact':
      return {
        label: `最终答案：${rule.expected}`,
        passed: rule.caseInsensitive
          ? answer.toLowerCase() === rule.expected.toLowerCase()
          : answer === rule.expected,
      };
    case 'number':
      return {
        label: `最终数值：${rule.expected}`,
        passed: numeric(answer) !== undefined && numeric(answer) === numeric(rule.expected),
      };
    case 'json': {
      let passed = false;
      try {
        passed = canonical(JSON.parse(text)) === canonical(rule.expected);
      } catch {
        /* Malformed or deeply nested output fails the check. */
      }
      return { label: '合法 JSON，字段、类型及值全部匹配', passed };
    }
    case 'uppercase':
      return { label: '英文字母全部大写', passed: /[A-Z]/.test(text) && !/[a-z]/.test(text) };
    case 'lines':
      return {
        label: `恰好 ${rule.count} 个非空行`,
        passed: text.split(/\r?\n/).filter((x) => x.trim()).length === rule.count,
      };
    case 'bullets': {
      const lines = text.split(/\r?\n/).filter((x) => x.trim());
      return {
        label: `恰好 ${rule.count} 行以“- ”开头`,
        passed: lines.length === rule.count && lines.every((x) => /^- \S.*$/.test(x)),
      };
    }
    case 'contains': {
      const count = text.split(rule.value).length - 1;
      return {
        label: `包含 ${rule.value}${rule.count === undefined ? '' : ` 恰好 ${rule.count} 次`}`,
        passed: rule.count === undefined ? count > 0 : count === rule.count,
      };
    }
    case 'excludes':
      return {
        label: `不含 ${rule.value}（忽略大小写）`,
        passed: !text.toLowerCase().includes(rule.value.toLowerCase()),
      };
    case 'starts':
      return { label: `以 ${rule.value} 开头`, passed: text.startsWith(rule.value) };
    case 'ends':
      return { label: `以 ${rule.value} 结尾`, passed: text.endsWith(rule.value) };
    case 'words': {
      const count = text ? text.split(/\s+/).length : 0;
      return {
        label: `${rule.min}–${rule.max} 个空白分隔词`,
        passed: count >= rule.min && count <= rule.max,
      };
    }
  }
}
export function gradeAnswer(test: BenchmarkCase, output: string) {
  const checks = test.rules.map((rule) => check(rule, output));
  return {
    passed: checks.length > 0 && output.trim().length > 0 && checks.every((x) => x.passed),
    checks,
  };
}
export const isCompleted = (result: BenchmarkCaseResult) =>
  ['passed', 'failed', 'error', 'cancelled'].includes(result.status);
export function summarizeModel(model: BenchmarkModelResult) {
  const total = model.cases.length;
  const passed = model.cases.filter((x) => x.status === 'passed').length;
  const responded = model.cases.filter((x) => x.status === 'passed' || x.status === 'failed');
  const done = model.cases.filter(isCompleted).length;
  const times = responded.flatMap((x) => (x.elapsedMs === undefined ? [] : [x.elapsedMs]));
  const ttfts = responded
    .flatMap((x) => (x.ttftMs === undefined ? [] : [x.ttftMs]))
    .sort((a, b) => a - b);
  const complete = done === total && !model.cases.some((x) => x.status === 'cancelled');
  return {
    total,
    passed,
    done,
    responded: responded.length,
    complete,
    score: total ? (passed / total) * 100 : 0,
    averageMs: times.length ? times.reduce((a, b) => a + b, 0) / times.length : undefined,
    medianTtftMs: ttfts.length
      ? (ttfts[Math.floor((ttfts.length - 1) / 2)] + ttfts[Math.floor(ttfts.length / 2)]) / 2
      : undefined,
  };
}
