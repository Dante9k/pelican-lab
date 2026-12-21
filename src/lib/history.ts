import type { RunRecord } from '../../shared/types';
const MAX_RUNS = 30;
const MAX_BYTES = 30 * 1024 * 1024;
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pelican-lab', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('runs', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function getHistory(): Promise<RunRecord[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('runs', 'readonly');
      const request = transaction.objectStore('runs').getAll();
      request.onsuccess = () =>
        resolve(
          (request.result as RunRecord[]).sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
        );
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
export async function saveRun(record: RunRecord): Promise<void> {
  if (new Blob([JSON.stringify(record)]).size > MAX_BYTES)
    throw new Error('单份报告超过本机存储上限，请手动导出。');
  const previous = await getHistory();
  const candidates = [record, ...previous.filter((item) => item.id !== record.id)];
  let bytes = 0;
  const keep = candidates.filter((item, index) => {
    bytes += new Blob([JSON.stringify(item)]).size;
    return index < MAX_RUNS && (index === 0 || bytes <= MAX_BYTES);
  });
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('runs', 'readwrite');
      const store = transaction.objectStore('runs');
      store.clear();
      keep.forEach((item) => store.put(item));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}
export async function clearHistory(): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('runs', 'readwrite');
      transaction.objectStore('runs').clear();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}
export function downloadFile(filename: string, content: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function exportRun(record: RunRecord, format: 'json' | 'csv') {
  const stem = `pelican-${record.benchmark ? 'benchmark-' : ''}${record.startedAt.replace(/[:.]/g, '-')}`;
  if (format === 'json') return downloadFile(`${stem}.json`, JSON.stringify(record, null, 2));
  const cell = (value: unknown) => {
    let text = value == null ? '' : String(value);
    if (/^\s*[=+@\-]|^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const rows = record.benchmark
    ? [
        [
          'model',
          'suite',
          'case_id',
          'status',
          'elapsed_ms',
          'ttft_ms',
          'completion_tokens',
          'attempts',
          'error',
          'demo',
          'version',
          'source_id',
          'reference',
          'output',
          'run_complete',
          'finish_reason',
        ],
        ...record.benchmark.models.flatMap((model) =>
          model.cases.map((test) => {
            const definition = record.benchmark!.plan.cases.find((item) => item.id === test.caseId);
            return [
              model.modelId,
              test.suiteId,
              test.caseId,
              test.status,
              test.elapsedMs,
              test.ttftMs,
              test.usage?.completionTokens,
              test.attempts,
              test.error,
              record.demo,
              record.benchmark!.plan.version,
              definition?.sourceId,
              definition?.expected,
              test.output,
              record.benchmark!.complete,
              test.finishReason,
            ];
          }),
        ),
      ]
    : [
        [
          'model',
          'status',
          'elapsed_ms',
          'ttft_ms',
          'completion_tokens',
          'attempts',
          'error',
          'demo',
        ],
        ...record.results.map((r) => [
          r.modelId,
          r.status,
          r.elapsedMs,
          r.ttftMs,
          r.usage?.completionTokens,
          r.attempts,
          r.error,
          record.demo,
        ]),
      ];
  downloadFile(
    `${stem}.csv`,
    `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}`,
    'text/csv;charset=utf-8',
  );
}
