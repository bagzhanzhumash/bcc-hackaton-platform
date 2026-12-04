import { IconCode } from './icons';

export interface CodeBlockProps {
  code: string;
  /** Имя файла в шапке блока. */
  file?: string;
  /** Номер первой строки snippet (CodeLocation.line). Если задан — показываются номера строк. */
  startLine?: number;
  /** Подсвечиваемая строка (абсолютный номер). По умолчанию — startLine. */
  highlightLine?: number;
  /** Без номеров строк, с переносами (для журналов и сетевых запросов). */
  plain?: boolean;
  className?: string;
}

/** Моноширинный блок кода в тёмной теме: шапка с файлом, номера строк, подсветка строки находки. */
export function CodeBlock({ code, file, startLine, highlightLine, plain, className }: CodeBlockProps) {
  const lines = code.replace(/\n$/, '').split('\n');
  const first = startLine ?? 1;
  const hl = highlightLine ?? startLine;
  return (
    <div className={`pf-code ${className ?? ''}`}>
      {file && (
        <div className="pf-code__head">
          <IconCode size={14} />
          <span>{file}{startLine !== undefined ? `:${hl ?? startLine}` : ''}</span>
        </div>
      )}
      <pre className="pf-code__pre">
        {plain || startLine === undefined ? (
          <code className="pf-code__plain">{code}</code>
        ) : (
          <code>
            {lines.map((l, i) => {
              const n = first + i;
              return (
                <span key={i} className={`pf-code__line ${n === hl ? 'pf-code__line--hl' : ''}`}>
                  <span className="pf-code__ln">{n}</span>
                  <span>{l || ' '}</span>
                </span>
              );
            })}
          </code>
        )}
      </pre>
    </div>
  );
}
