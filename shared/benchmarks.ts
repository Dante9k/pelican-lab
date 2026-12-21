import type { Usage } from './types.js';

export type BenchmarkSuiteId =
  'mmlu-pro' | 'gsm8k' | 'bbh' | 'instructions' | 'code' | 'json' | 'retrieval';
export type CheckRule =
  | { kind: 'exact'; expected: string; caseInsensitive?: boolean }
  | { kind: 'number'; expected: string }
  | { kind: 'json'; expected: unknown }
  | { kind: 'uppercase' }
  | { kind: 'lines'; count: number }
  | { kind: 'bullets'; count: number }
  | { kind: 'contains'; value: string; count?: number }
  | { kind: 'excludes'; value: string }
  | { kind: 'starts'; value: string }
  | { kind: 'ends'; value: string }
  | { kind: 'words'; min: number; max: number };
export interface BenchmarkCase {
  id: string;
  suiteId: BenchmarkSuiteId;
  title: string;
  prompt: string;
  rules: CheckRule[];
  expected: string;
  demoAnswer: string;
  source: string;
  sourceId: string;
}
export interface BenchmarkSuite {
  id: BenchmarkSuiteId;
  name: string;
  dimension: string;
  description: string;
  provenance: string;
  methodology: string;
  source: string;
  cases: BenchmarkCase[];
}
export type CaseStatus = 'queued' | 'running' | 'passed' | 'failed' | 'error' | 'cancelled';
export interface BenchmarkCaseResult {
  caseId: string;
  suiteId: BenchmarkSuiteId;
  status: CaseStatus;
  output: string;
  checks?: { label: string; passed: boolean }[];
  error?: string;
  elapsedMs?: number;
  ttftMs?: number;
  usage?: Usage;
  attempts?: number;
  finishReason?: string;
}
export interface BenchmarkModelResult {
  modelId: string;
  cases: BenchmarkCaseResult[];
}
export interface BenchmarkPlan {
  version: string;
  preset: 'quick' | 'full';
  suiteIds: BenchmarkSuiteId[];
  cases: BenchmarkCase[];
}
export interface BenchmarkReport {
  plan: BenchmarkPlan;
  models: BenchmarkModelResult[];
  complete: boolean;
}
