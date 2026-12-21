import { useState } from 'react';
import { Download, Code2, Image } from 'lucide-react';
import type { TestResult } from '../../shared/types';
import { svgDataUrl } from '../lib/svg';
import { downloadFile } from '../lib/history';
import { Modal } from './Modal';

export function ResultDetail({
  result,
  demo,
  onClose,
}: {
  result: TestResult;
  demo: boolean;
  onClose: () => void;
}) {
  const [code, setCode] = useState(!result.svg);
  return (
    <Modal title={result.modelId} onClose={onClose} wide>
      <div className="detail-toolbar">
        <div className="segmented">
          <button
            className={!code ? 'active' : ''}
            disabled={!result.svg}
            onClick={() => setCode(false)}
          >
            <Image size={16} />
            作品预览
          </button>
          <button className={code ? 'active' : ''} onClick={() => setCode(true)}>
            <Code2 size={16} />
            原始输出
          </button>
        </div>
        {result.svg && (
          <button
            className="button secondary small"
            onClick={() =>
              downloadFile(
                `${result.modelId.replace(/[^a-zA-Z0-9_-]/g, '_')}.svg`,
                result.svg!,
                'image/svg+xml',
              )
            }
          >
            <Download size={15} />
            下载 SVG
          </button>
        )}
      </div>
      {demo && <p className="inline-note">演示作品由本应用预置，不能用于评价对应模型。</p>}
      {result.error && <div className="notice error">{result.error}</div>}
      {code ? (
        <pre className="code-output">{result.output || '没有可显示的模型输出。'}</pre>
      ) : (
        <div className="detail-preview">
          <img src={svgDataUrl(result.svg!)} alt={`${result.modelId} 生成的鹈鹕作品`} />
        </div>
      )}
      <div className="detail-stats">
        <span>
          总耗时 <b>{result.elapsedMs ? `${(result.elapsedMs / 1000).toFixed(2)} s` : '—'}</b>
        </span>
        <span>
          首字耗时 <b>{result.ttftMs ? `${(result.ttftMs / 1000).toFixed(2)} s` : '—'}</b>
        </span>
        <span>
          输出 tokens <b>{result.usage?.completionTokens?.toLocaleString() ?? '未提供'}</b>
        </span>
        <span>
          请求次数 <b>{result.attempts ?? '—'}</b>
        </span>
      </div>
    </Modal>
  );
}
