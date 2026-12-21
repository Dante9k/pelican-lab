// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadFile, exportRun } from '../src/lib/history';
import { DEFAULT_SETTINGS, type RunRecord } from '../shared/types';
import { createBenchmarkPlan } from '../src/benchmarks/catalog';

let blobs: Blob[];
let filename: string;
const record: RunRecord = {
  id: 'qa-run',
  startedAt: '2026-12-21T00:00:00Z',
  finishedAt: '2026-12-21T00:00:01Z',
  endpoint: 'https://example.invalid/v1',
  demo: false,
  settings: DEFAULT_SETTINGS,
  results: [{ modelId: ' =SUM(1,2)', status: 'error', output: '', error: 'line "one"\nline two' }],
};
const read = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsText(blob);
  });
beforeEach(() => {
  blobs = [];
  filename = '';
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL(blob: Blob) {
        blobs.push(blob);
        return 'blob:qa-download';
      }
      static revokeObjectURL() {}
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.isConnected).toBe(true);
    filename = this.download;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe('report and artwork exports', () => {
  it('exports parseable JSON with metadata and raw results', async () => {
    exportRun(record, 'json');
    expect(filename).toMatch(/\.json$/);
    expect(JSON.parse(await read(blobs[0]))).toEqual(record);
    expect(await read(blobs[0])).not.toMatch(/apiKey|accessToken/);
  });
  it('quotes multiline CSV cells and neutralizes formula-like model names', async () => {
    exportRun(record, 'csv');
    const text = await read(blobs[0]);
    expect(filename).toMatch(/\.csv$/);
    expect(text).toContain('"\' =SUM(1,2)"');
    expect(text).toContain('"line ""one""\nline two"');
  });
  it('uses an SVG content type and removes the temporary link', async () => {
    downloadFile('drawing.svg', '<svg/>', 'image/svg+xml');
    expect(filename).toBe('drawing.svg');
    expect(blobs[0].type).toBe('image/svg+xml');
    expect(document.querySelector('a[download]')).toBeNull();
  });
  it('exports benchmark question-level results with provenance and escaped output', async () => {
    const plan = createBenchmarkPlan(['gsm8k'], 'quick');
    exportRun(
      {
        ...record,
        benchmark: {
          plan,
          complete: false,
          models: [
            {
              modelId: 'model-a',
              cases: [
                {
                  caseId: plan.cases[0].id,
                  suiteId: 'gsm8k',
                  status: 'error',
                  error: 'HTTP 429',
                  output: '=1+1',
                },
              ],
            },
          ],
        },
      },
      'csv',
    );
    const text = await read(blobs[0]);
    expect(filename).toMatch(/^pelican-benchmark-.*\.csv$/);
    expect(text).toContain('source_id');
    expect(text).toContain(plan.cases[0].sourceId);
    expect(text).toContain('HTTP 429');
    expect(text).toContain('"\'=1+1"');
    expect(text).toContain('false');
  });
});
