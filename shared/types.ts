export type ModelStatus =
  'idle' | 'queued' | 'running' | 'success' | 'invalid' | 'error' | 'cancelled';
export interface ModelInfo {
  id: string;
  ownedBy: string;
  created?: number;
}
export interface Usage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}
export interface TestResult {
  modelId: string;
  status: ModelStatus;
  output: string;
  svg?: string;
  error?: string;
  elapsedMs?: number;
  ttftMs?: number;
  usage?: Usage;
  attempts?: number;
  finishedAt?: string;
}
export interface Connection {
  baseUrl: string;
  apiKey: string;
  accessToken: string;
}
export interface TestSettings {
  concurrency: number;
  timeoutSeconds: number;
  retries: number;
  maxTokens: number;
  tokenParameter: 'max_tokens' | 'max_completion_tokens';
  prompt: string;
}
export interface RunRecord {
  id: string;
  startedAt: string;
  finishedAt: string;
  endpoint: string;
  demo: boolean;
  settings: TestSettings;
  results: TestResult[];
  benchmark?: import('./benchmarks.js').BenchmarkReport;
}
export type RunEvent =
  | { type: 'start'; attempt: number }
  | { type: 'delta'; text: string }
  | { type: 'retry'; attempt: number; delayMs: number }
  | {
      type: 'done';
      output: string;
      elapsedMs: number;
      ttftMs?: number;
      usage?: Usage;
      attempts: number;
      finishReason?: string;
    }
  | { type: 'error'; message: string };
export const DEFAULT_PROMPT =
  'Generate an SVG of a pelican riding a bicycle. Return only a complete, self-contained SVG. Use a viewBox, a clean light background, and no external assets or scripts.';
export const DEFAULT_SETTINGS: TestSettings = {
  concurrency: 3,
  timeoutSeconds: 120,
  retries: 1,
  maxTokens: 8192,
  tokenParameter: 'max_tokens',
  prompt: DEFAULT_PROMPT,
};
