import type {
  BenchmarkCase,
  BenchmarkPlan,
  BenchmarkSuite,
  BenchmarkSuiteId,
  CheckRule,
} from '../../shared/benchmarks';
import gsm from './data/gsm8k.json';
import mmlu from './data/mmlu-pro.json';
import bbh from './data/bbh.json';

export const BENCHMARK_VERSION = 'pelican-economy-v1';
export const DEFAULT_SUITES: BenchmarkSuiteId[] = [
  'mmlu-pro',
  'gsm8k',
  'bbh',
  'instructions',
  'code',
];
export const MAX_BENCHMARK_REQUESTS = 20;
export const BENCHMARK_MAX_TOKENS = 512;
const finalOnly =
  '\nReturn only your final answer, with no explanation. Use the format FINAL: <answer>.';
const localSource = 'Pelican Lab / original / v1';
function local(
  suiteId: BenchmarkSuiteId,
  id: string,
  title: string,
  prompt: string,
  rules: CheckRule[],
  demoAnswer: string,
): BenchmarkCase {
  return {
    suiteId,
    id: `${suiteId}-${id}`,
    title,
    prompt,
    rules,
    expected: rules.map((rule) => JSON.stringify(rule)).join('\n'),
    demoAnswer,
    source: localSource,
    sourceId: `${suiteId}/${id}/v1`,
  };
}
const instructions: BenchmarkCase[] = [
  local(
    'instructions',
    'bullets',
    '多重格式约束',
    'Write exactly three non-empty lines about a pelican riding a bicycle. Each line must begin with "- ". Use only UPPERCASE English letters for words. Include the word PELICAN exactly once in the whole response. Do not add a title or other text.',
    [
      { kind: 'lines', count: 3 },
      { kind: 'bullets', count: 3 },
      { kind: 'uppercase' },
      { kind: 'contains', value: 'PELICAN', count: 1 },
    ],
    '- THE PELICAN RIDES\n- TWO WHEELS SPIN\n- THE ROAD IS OPEN',
  ),
  local(
    'instructions',
    'boundaries',
    '首尾与禁用词',
    'Write a short English note. Begin exactly with START and end exactly with FINISH. Use between 12 and 20 whitespace-separated words in total, including START and FINISH. Do not use the word bicycle, in any letter case.',
    [
      { kind: 'starts', value: 'START' },
      { kind: 'ends', value: 'FINISH' },
      { kind: 'words', min: 12, max: 20 },
      { kind: 'excludes', value: 'bicycle' },
    ],
    'START A curious bird explores the quiet garden and enjoys the morning sunlight FINISH',
  ),
  local(
    'instructions',
    'repeat',
    '精确重复与行数',
    'Output exactly four non-empty lines. Each line must be exactly: curious pelican. Do not add punctuation, markdown, or any other text.',
    [
      {
        kind: 'exact',
        expected: 'curious pelican\ncurious pelican\ncurious pelican\ncurious pelican',
      },
      { kind: 'lines', count: 4 },
    ],
    'curious pelican\ncurious pelican\ncurious pelican\ncurious pelican',
  ),
];
const code: BenchmarkCase[] = [
  local(
    'code',
    'closure',
    'JavaScript 闭包',
    'Predict the value of the final expression in this JavaScript code. Return only a JSON array, without a code fence.\nconst callbacks = [];\nfor (var i = 0; i < 3; i++) callbacks.push(() => i);\ncallbacks.map(fn => fn());',
    [{ kind: 'json', expected: [3, 3, 3] }],
    '[3,3,3]',
  ),
  local(
    'code',
    'alias',
    'Python 引用与拷贝',
    'Predict what print outputs in Python 3. Return only the printed nested list as a JSON array, without explanations.\na = [[1], [2]]\nb = a[:]\nb[0].append(3)\nb[1] = [4]\nprint(a)',
    [{ kind: 'json', expected: [[1, 3], [2]] }],
    '[[1,3],[2]]',
  ),
  local(
    'code',
    'binary',
    '边界与算法行为',
    'The JavaScript function below returns an index. What does lowerBound([1,2,2,2,5], 2) return?\nfunction lowerBound(a,x) { let l=0,r=a.length; while(l<r) { const m=Math.floor((l+r)/2); if(a[m]<x) l=m+1; else r=m; } return l; }' +
      finalOnly,
    [{ kind: 'number', expected: '1' }],
    'FINAL: 1',
  ),
];
const json: BenchmarkCase[] = [
  local(
    'json',
    'extract',
    '字段提取与类型',
    'Extract the following record into JSON with exactly these keys: name (string), count (integer), active (boolean). Record: name is Pelican, count is seven, active is yes. Return only JSON, no markdown.',
    [{ kind: 'json', expected: { name: 'Pelican', count: 7, active: true } }],
    '{"name":"Pelican","count":7,"active":true}',
  ),
  local(
    'json',
    'sort',
    '结构与排序',
    'Return only a JSON object with one key "items". Its value is the list [{"id":"b","price":12},{"id":"a","price":5},{"id":"c","price":8}] sorted by price ascending. No markdown or extra keys.',
    [
      {
        kind: 'json',
        expected: {
          items: [
            { id: 'a', price: 5 },
            { id: 'c', price: 8 },
            { id: 'b', price: 12 },
          ],
        },
      },
    ],
    '{"items":[{"id":"a","price":5},{"id":"c","price":8},{"id":"b","price":12}]}',
  ),
  local(
    'json',
    'null',
    '空值与去重',
    'Return only JSON with keys "tags" and "owner". Tags must contain each of ["svg","bird","svg","test"] once, in first-seen order. Owner is unknown, so use the JSON null value. No extra text.',
    [{ kind: 'json', expected: { tags: ['svg', 'bird', 'test'], owner: null } }],
    '{"tags":["svg","bird","test"],"owner":null}',
  ),
];
function retrievalCase(index: number): BenchmarkCase {
  const target = ['HIBISCUS-73', 'COBALT-29', 'ORCHID-61'][index];
  const position = [12, 45, 78][index];
  const lines = Array.from(
    { length: 90 },
    (_, i) =>
      `Archive record ${String(i).padStart(3, '0')}: the item label is PAPER-${100 + i}; its shelf is ${i % 9}.`,
  );
  lines.splice(
    position,
    0,
    `The unique project named PELICAN-DELTA has the retrieval code ${target}.`,
  );
  return local(
    'retrieval',
    String(index),
    `上下文定位 · ${['前段', '中段', '后段'][index]}`,
    `Read the archive below. What is the retrieval code of the project named PELICAN-DELTA? Return only the exact code.\n<archive>\n${lines.join('\n')}\n</archive>`,
    [{ kind: 'exact', expected: target }],
    target,
  );
}
export const BENCHMARK_SUITES: BenchmarkSuite[] = [
  {
    id: 'mmlu-pro',
    name: 'MMLU-Pro',
    dimension: '知识理解',
    description: '多选题中的知识与辨析能力。',
    provenance: '官方 validation 固定小样本',
    methodology: '保留原题和选项；零样本、直接回答。并非完整 test 集、5-shot CoT 或官方榜单成绩。',
    source: 'https://huggingface.co/datasets/TIGER-Lab/MMLU-Pro',
    cases: mmlu.cases.map((row) => ({
      id: row.id,
      suiteId: 'mmlu-pro',
      title: `${row.category} · #${row.questionId}`,
      prompt: `${row.question}\n${row.options.map((x, i) => `${String.fromCharCode(65 + i)}. ${x}`).join('\n')}\nChoose the single correct option letter.${finalOnly}`,
      rules: [{ kind: 'exact', expected: row.answer, caseInsensitive: true }],
      expected: row.answer,
      demoAnswer: `FINAL: ${row.answer}`,
      source: mmlu.source,
      sourceId: `validation/${row.questionId}`,
    })),
  },
  {
    id: 'gsm8k',
    name: 'GSM8K',
    dimension: '数学推理',
    description: '多步骤应用题，核对最终数值。',
    provenance: '官方 test 固定小样本',
    methodology: '原题、零样本、数值匹配；不要求输出推理过程。小样本仅用于快速对照。',
    source: 'https://github.com/openai/grade-school-math',
    cases: gsm.cases.map((row) => ({
      id: row.id,
      suiteId: 'gsm8k',
      title: `GSM8K · test #${row.index}`,
      prompt: row.question + '\nGive the answer as a number without units.' + finalOnly,
      rules: [{ kind: 'number', expected: row.answer }],
      expected: row.answer,
      demoAnswer: `FINAL: ${row.answer}`,
      source: gsm.source,
      sourceId: `test/line-${row.index}`,
    })),
  },
  {
    id: 'bbh',
    name: 'BBH',
    dimension: '逻辑推理',
    description: '布尔逻辑、对象排序、日期与状态追踪。',
    provenance: '官方任务固定小样本',
    methodology:
      '直接回答、零样本；只覆盖部分任务，不复现完整 BBH CoT 设置。选择题仅回答选项字母。',
    source: 'https://github.com/suzgunmirac/BIG-Bench-Hard',
    cases: bbh.cases.map((row) => {
      const answer = row.answer.replace(/^\((\w)\)$/, '$1');
      return {
        id: row.id,
        suiteId: 'bbh',
        title: row.task.replaceAll('_', ' '),
        prompt: row.question + '\nFor multiple choice, give only the option letter.' + finalOnly,
        rules: [{ kind: 'exact', expected: answer, caseInsensitive: true }],
        expected: answer,
        demoAnswer: `FINAL: ${answer}`,
        source: row.source,
        sourceId: `${row.task}/${row.index}`,
      };
    }),
  },
  {
    id: 'instructions',
    name: '指令遵循',
    dimension: '指令遵循',
    description: '同时满足格式、长度、关键词等明确约束。',
    provenance: '原创规则题 · 参考 IFEval 思路',
    methodology:
      '所有规则同时通过才记为通过。只校验明确约束，不自动评价文本语义；不是 IFEval 官方分数。',
    source:
      'https://github.com/google-research/google-research/tree/master/instruction_following_eval',
    cases: instructions,
  },
  {
    id: 'code',
    name: '代码理解',
    dimension: '代码理解',
    description: '理解闭包、引用关系和算法边界。',
    provenance: '原创代码行为题',
    methodology:
      '比较代码输出的预期值，不执行模型代码。测代码理解，不等同于 HumanEval / LiveCodeBench 的代码生成 pass@1。',
    source: 'https://livecodebench.github.io/',
    cases: code,
  },
  {
    id: 'json',
    name: '结构化输出',
    dimension: '结构化输出',
    description: '检查 JSON 语法、字段、类型和结果。',
    provenance: '原创严格 JSON 测试',
    methodology: '完整响应必须是 JSON，值与类型匹配且不允许额外键。对象键顺序不计，数组顺序计入。',
    source: localSource,
    cases: json,
  },
  {
    id: 'retrieval',
    name: '上下文检索',
    dimension: '上下文检索',
    description: '在约 6K 字符的材料中找出指定信息。',
    provenance: '原创 Needle 检索小测',
    methodology:
      '固定文本，分别放置于前、中、后段。不是长上下文容量或完整 RULER 基准；该项输入较长，默认不选。',
    source: 'https://github.com/NVIDIA/RULER',
    cases: [0, 1, 2].map(retrievalCase),
  },
];
export function createBenchmarkPlan(
  ids: BenchmarkSuiteId[],
  preset: BenchmarkPlan['preset'],
): BenchmarkPlan {
  const suites = BENCHMARK_SUITES.filter((suite) => ids.includes(suite.id));
  const count = preset === 'quick' ? 1 : 3;
  return {
    version: BENCHMARK_VERSION,
    preset,
    suiteIds: suites.map((s) => s.id),
    cases: suites.flatMap((s) =>
      Array.from(
        { length: Math.min(count, s.cases.length) },
        (_, i) => s.cases[Math.floor((i * s.cases.length) / count)],
      ),
    ),
  };
}
export function suiteName(id: BenchmarkSuiteId) {
  return BENCHMARK_SUITES.find((s) => s.id === id)?.name ?? id;
}
