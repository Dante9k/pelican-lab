import { useEffect, useRef, useState } from 'react';
import type { BenchmarkPlan } from '../../shared/benchmarks';
import type { Connection, ModelInfo, RunRecord, TestSettings } from '../../shared/types';
import { executeBenchmark, type BenchmarkUpdate } from '../benchmarks/runner';
import { testModel } from '../lib/api';

export function useBenchmarkRunner(onComplete: (record: RunRecord) => Promise<void>) {
  const [running, setRunning] = useState(false);
  const [update, setUpdate] = useState<BenchmarkUpdate>({ models: [], done: 0, total: 0 });
  const [record, setRecord] = useState<RunRecord | null>(null);
  const [error, setError] = useState('');
  const [activePlan, setActivePlan] = useState<BenchmarkPlan | null>(null);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(onComplete);
  latest.current = onComplete;
  useEffect(() => () => controller.current?.abort(), []);
  const start = async (
    models: ModelInfo[],
    plan: BenchmarkPlan,
    connection: Connection,
    settings: TestSettings,
    demo: boolean,
  ) => {
    if (controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setError('');
    setRecord(null);
    setActivePlan(plan);
    setUpdate({ models: [], done: 0, total: models.length * plan.cases.length });
    try {
      const result = await executeBenchmark({
        models,
        plan,
        connection,
        settings,
        demo,
        signal: abort.signal,
        transport: testModel,
        onUpdate: setUpdate,
      });
      setRecord(result);
      await latest.current(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '评测未完成。');
    } finally {
      controller.current = null;
      setRunning(false);
    }
  };
  return {
    running,
    update,
    record,
    error,
    activePlan,
    start,
    cancel: () => controller.current?.abort(),
    reset: () => {
      if (!controller.current) {
        setRecord(null);
        setActivePlan(null);
        setUpdate({ models: [], done: 0, total: 0 });
        setError('');
      }
    },
  };
}
export type BenchmarkRunner = ReturnType<typeof useBenchmarkRunner>;
