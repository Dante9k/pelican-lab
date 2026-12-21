import type { ModelInfo, RunEvent } from '../../shared/types';
export const DEMO_MODELS: ModelInfo[] = [
  { id: 'gpt-4.1', ownedBy: 'OpenAI' },
  { id: 'claude-sonnet-4', ownedBy: 'Anthropic' },
  { id: 'gemini-2.5-pro', ownedBy: 'Google' },
  { id: 'deepseek-chat', ownedBy: 'DeepSeek' },
  { id: 'qwen3-235b-a22b', ownedBy: 'Qwen' },
  { id: 'gpt-4.1-mini', ownedBy: 'OpenAI' },
];
export function pelicanSvg(variant = 0): string {
  const palettes = [
    ['#23695d', '#efb765', '#eff5ed'],
    ['#6463a6', '#efb064', '#f2f0f8'],
    ['#5286a1', '#f0bc55', '#edf5fa'],
    ['#c47752', '#eac26b', '#fcf3ed'],
  ];
  const [ink, gold, bg] = palettes[variant % palettes.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320"><rect width="480" height="320" fill="${bg}"/><circle cx="370" cy="69" r="30" fill="${gold}" opacity=".45"/><path d="M32 265H448" stroke="${ink}" stroke-width="2" opacity=".16"/><ellipse cx="241" cy="269" rx="154" ry="9" fill="${ink}" opacity=".06"/><g fill="none" stroke="${ink}" stroke-width="5"><circle cx="139" cy="217" r="47"/><circle cx="339" cy="217" r="47"/><circle cx="139" cy="217" r="38" opacity=".18"/><circle cx="339" cy="217" r="38" opacity=".18"/><path d="m139 217 58-81 47 81H139l71-60 34 60 69-79 26 79m-32-100 6 21m-13-21h29m-132 19-9-19m-19 0h39" stroke-linecap="round" stroke-linejoin="round"/><circle cx="244" cy="217" r="10"/><path d="m244 217 24 16h18"/></g><path d="M162 113c6-39 48-46 84-23 13 8 22 8 28 0l-2-48c-1-31 44-37 52-9 6 20-4 30-13 34l-2 58c-1 40-70 54-110 34Z" fill="#fffdf7" stroke="${ink}" stroke-width="3.5" stroke-linejoin="round"/><path d="M170 113c37-14 57 29 93 12-15 35-70 32-93-12Z" fill="${ink}" opacity=".22"/><path d="m316 42 94 13-93 30c-19-8-23-24-1-43Z" fill="${gold}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="m316 42 94 13-100 5" fill="#f6d789" stroke="${ink}" stroke-width="2"/><circle cx="304" cy="33" r="4" fill="${ink}"/><path d="m245 158-19 21 34 36m17-61 18 17 20-24" fill="none" stroke="${gold}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="m259 215 14 2m40-70 13-4" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><path d="m160 113-22-13 15 27" fill="#fffdf7" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/></svg>`;
}
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
export async function runDemo(index: number, signal: AbortSignal, emit: (event: RunEvent) => void) {
  const started = performance.now();
  emit({ type: 'start', attempt: 1 });
  await wait(350 + index * 120, signal);
  const svg = pelicanSvg(index);
  for (let offset = 0; offset < svg.length; offset += 180) {
    emit({ type: 'delta', text: svg.slice(offset, offset + 180) });
    await wait(60, signal);
  }
  emit({
    type: 'done',
    output: svg,
    elapsedMs: Math.round(performance.now() - started),
    ttftMs: 350 + index * 120,
    attempts: 1,
  });
}
