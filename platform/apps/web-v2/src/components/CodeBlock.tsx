import { useState, type ReactNode } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';
import { cn } from '../utils/cn';

/** Минимальная подсветка без зависимостей: комментарии, строки, числа, ключевые слова, HTTP-статусы. */
const TOKEN = /((?<![:\w])\/\/.*$|^\s*#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(\b(?:GET|POST|PUT|PATCH|DELETE|HTTP\/\d(?:\.\d)?)\b|←\s*\d{3}[^\n]*)|(\b(?:const|let|var|await|async|return|function|if|else|new|import|from|export|true|false|null|undefined)\b)|(\b\d+(?:\.\d+)?\b)/gm;

function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const cls = m[1] ? 'code-tok-com' : m[2] ? 'code-tok-str' : m[3] ? 'code-tok-http' : m[4] ? 'code-tok-kw' : 'code-tok-num';
    out.push(<span key={m.index} className={cls}>{m[0]}</span>);
    last = m.index + m[0].length;
    if (m[0].length === 0) TOKEN.lastIndex++;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

export interface CodeBlockProps {
  code: string;
  /** Имя файла в шапке блока. */
  file?: string;
  /** Номер первой строки snippet (CodeLocation.line). Если задан — показываются номера строк. */
  startLine?: number;
  /** Подсвечиваемая строка (абсолютный номер). По умолчанию — startLine. */
  highlightLine?: number;
  /** Без номеров строк, с переносами (журналы, сетевые запросы). */
  plain?: boolean;
  /** Заголовок шапки, если нет file (например, «Сетевой журнал»). */
  label?: ReactNode;
  /** Ограничить высоту с прокруткой (px). */
  maxHeight?: number;
  className?: string;
}

/**
 * Блок кода на тёмном корпусе «борта»: шапка с файлом и кнопкой «Скопировать», номера строк,
 * строка находки выделена красной меткой слева.
 */
export function CodeBlock({ code, file, startLine, highlightLine, plain, label, maxHeight, className }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const text = code.replace(/\n$/, '');
  const lines = text.split('\n');
  const first = startLine ?? 1;
  const hl = highlightLine ?? startLine;
  const numbered = !plain && startLine !== undefined;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* буфер недоступен — молча */ }
  };

  return (
    <div className={cn('w-full overflow-hidden rounded-md bg-board [contain:inline-size] text-[12.5px] leading-[20px] text-board-ink ring-1 ring-board-3/60', className)}>
      <div className="flex h-9 items-center gap-2 border-b border-white/[0.08] bg-board-2/70 pl-3 pr-1.5 text-xs text-board-mute">
        <FileCode2 size={14} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate font-mono">
          {file ? <>{file}{startLine !== undefined && <span className="text-board-ink">:{hl ?? startLine}</span>}</> : label ?? 'Фрагмент'}
        </span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex h-7 items-center gap-1.5 rounded px-2 font-sans font-medium text-board-mute transition-colors hover:bg-white/[0.08] hover:text-board-ink"
          aria-label="Скопировать код"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Скопировано' : 'Скопировать'}
        </button>
      </div>
      <pre className="scroll-thin m-0 overflow-auto py-2.5 font-mono" style={maxHeight ? { maxHeight } : undefined}>
        {numbered ? (
          <code className="block min-w-max">
            {lines.map((l, i) => {
              const n = first + i;
              const isHl = n === hl;
              return (
                <span key={i} className={cn('relative flex pr-4', isHl && 'bg-critical/20')}>
                  {isHl && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-critical" />}
                  <span className={cn('w-12 shrink-0 select-none pr-3 text-right tabular-nums', isHl ? 'text-white' : 'text-board-mute/70')}>{n}</span>
                  <span className="whitespace-pre">{l ? highlight(l) : ' '}</span>
                </span>
              );
            })}
          </code>
        ) : (
          <code className="block whitespace-pre-wrap break-words px-4">{lines.map((l, i) => <span key={i} className="block">{l ? highlight(l) : ' '}</span>)}</code>
        )}
      </pre>
    </div>
  );
}
