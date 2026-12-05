import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Code2, Globe, Image as ImageIcon, Maximize2, PlayCircle, Terminal, X } from 'lucide-react';
import type { Evidence, Platform } from '@preflight/shared';
import { cn } from '../utils/cn';
import { PLATFORM_LABEL } from '../utils/format';
import { CodeBlock } from './CodeBlock';
import { Spinner } from './ui/Spinner';
import { Tag } from './ui/Tag';

/** Заглушка: файл доказательства ещё не записан (404 / SPA-фолбэк). data-pw="evidence-pending". */
function EvidencePending({ kind }: { kind: 'screenshot' | 'video' | 'text' }) {
  return (
    <div className="hatch flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center" data-pw="evidence-pending">
      <Spinner size={18} className="text-ink-3" />
      <b className="text-sm font-semibold text-ink-2">Доказательство генерируется</b>
      <span className="text-xs text-ink-3">
        {kind === 'video' ? 'Видео появится после прогона' : kind === 'screenshot' ? 'Скриншот появится после прогона' : 'Файл появится после прогона'}
      </span>
    </div>
  );
}

/** Рамка телефона: iOS — «островок», Android — точка камеры. Пропорции профилей 390×844 и 360×800. */
function PhoneFrame({ platform, children, className }: { platform?: Platform; children: ReactNode; className?: string }) {
  const android = platform === 'android';
  return (
    <div
      data-frame="phone"
      className={cn(
        'relative w-full bg-[#15212F] p-[7px] shadow-[0_14px_30px_-12px_rgb(14_34_56/0.45),inset_0_0_0_1.5px_rgb(255_255_255/0.08)]',
        android ? 'aspect-[360/800] rounded-[22px]' : 'aspect-[390/844] rounded-[30px]',
        className,
      )}
    >
      <div className={cn('relative h-full w-full overflow-hidden bg-sunken', android ? 'rounded-[15px]' : 'rounded-[23px]')}>
        {android ? (
          <span aria-hidden className="absolute left-1/2 top-[7px] z-[2] h-[9px] w-[9px] -translate-x-1/2 rounded-full bg-[#15212F]" />
        ) : (
          <span aria-hidden className="absolute left-1/2 top-[7px] z-[2] h-[15px] w-[34%] -translate-x-1/2 rounded-full bg-[#15212F]" />
        )}
        {children}
      </div>
    </div>
  );
}

/** Кадр с собственной рамкой устройства (deviceFramed) или широкий кадр — без второй рамки. */
function BareShot({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return <div data-frame="bare" className={cn('relative w-full overflow-hidden', wide ? 'rounded-md border border-line bg-sunken' : 'rounded-lg')}>{children}</div>;
}

/** Скриншот с проверкой загрузки: при ошибке — заглушка вместо битой картинки. */
function ScreenshotImage({ src, alt, fit = 'cover', onWide }: { src: string; alt: string; fit?: 'cover' | 'contain'; onWide?: () => void }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (failed) return <div className="aspect-[390/844] w-full"><EvidencePending kind="screenshot" /></div>;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      className={cn('block h-full w-full', fit === 'cover' ? 'object-cover object-top' : 'object-contain')}
      onLoad={(e) => {
        const img = e.currentTarget;
        if (img.naturalWidth > img.naturalHeight * 1.2) onWide?.();
      }}
      onError={() => setFailed(true)}
    />
  );
}

function Caption({ ev, icon }: { ev: Evidence; icon: ReactNode }) {
  return (
    <figcaption className="mt-2.5 space-y-1.5">
      <span className="flex items-center gap-1.5 text-ink-3">
        {icon}
        {ev.platform && <Tag size="xs">{PLATFORM_LABEL[ev.platform]}</Tag>}
      </span>
      <span className="block text-sm leading-[18px] text-ink-2">{ev.caption}</span>
    </figcaption>
  );
}

function VideoEvidence({ ev, width }: { ev: Evidence; width: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [ev.url]);
  const body = failed || !ev.url ? (
    <div className="aspect-[390/844] w-full"><EvidencePending kind="video" /></div>
  ) : (
    <video
      className="block h-full w-full bg-black object-cover"
      src={ev.url}
      controls
      preload="metadata"
      playsInline
      aria-label={ev.caption ? `Видео: ${ev.caption}` : 'Видео-доказательство'}
      onError={() => setFailed(true)}
      // Первый кадр записи часто чёрный: показываем кадр чуть дальше начала, не меняя src (qa3 проверяет .webm)
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        if (v.currentTime === 0 && Number.isFinite(v.duration) && v.duration > 1) v.currentTime = Math.min(1, v.duration / 4);
      }}
    />
  );
  return (
    <figure className="m-0 shrink-0" style={{ width }}>
      {ev.deviceFramed ? <BareShot>{body}</BareShot> : <PhoneFrame platform={ev.platform}>{body}</PhoneFrame>}
      <Caption ev={ev} icon={<PlayCircle size={14} />} />
    </figure>
  );
}

const TEXT_META: Record<'log' | 'network' | 'code', { label: string; icon: ReactNode }> = {
  network: { label: 'Сетевой журнал', icon: <Globe size={15} /> },
  code: { label: 'Код', icon: <Code2 size={15} /> },
  log: { label: 'Журнал', icon: <Terminal size={15} /> },
};

/** log / network / code: content или текст по url (HTML-ответ SPA-фолбэка считаем отсутствием файла). */
function TextEvidence({ ev }: { ev: Evidence }) {
  const [text, setText] = useState<string | null>(ev.content ?? null);
  const [state, setState] = useState<'ok' | 'loading' | 'pending'>(ev.content ? 'ok' : ev.url ? 'loading' : 'pending');

  useEffect(() => {
    if (ev.content || !ev.url) return;
    let cancelled = false;
    setState('loading');
    fetch(ev.url)
      .then(async (r) => {
        const type = r.headers.get('content-type') ?? '';
        if (!r.ok || type.includes('text/html')) throw new Error('missing');
        const body = await r.text();
        if (!cancelled) { setText(body); setState('ok'); }
      })
      .catch(() => { if (!cancelled) setState('pending'); });
    return () => { cancelled = true; };
  }, [ev.url, ev.content]);

  const meta = TEXT_META[ev.kind as 'log' | 'network' | 'code'] ?? TEXT_META.log;

  return (
    <figure className="m-0 space-y-2">
      <figcaption className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
        <span className="text-ink-3">{meta.icon}</span>
        <b className="font-semibold text-ink">{meta.label}</b>
        <span className="min-w-0">{ev.caption}</span>
        {ev.platform && <Tag size="xs">{PLATFORM_LABEL[ev.platform]}</Tag>}
      </figcaption>
      {state === 'ok' && text !== null ? (
        <CodeBlock code={text} plain label={meta.label} maxHeight={320} />
      ) : (
        <div className="h-24 overflow-hidden rounded-md border border-line">
          {state === 'loading' ? <div className="grid h-full place-items-center"><Spinner className="text-ink-3" /></div> : <EvidencePending kind="text" />}
        </div>
      )}
    </figure>
  );
}

/** Полноэкранный просмотр скриншотов: стрелки, ←/→ с клавиатуры, Esc. */
function Lightbox({ shots, index, onIndex, onClose, wide }: { shots: Evidence[]; index: number | null; onIndex: (i: number) => void; onClose: () => void; wide: Record<string, boolean> }) {
  const current = index !== null ? shots[index] : undefined;
  const go = useCallback((d: number) => {
    if (index === null) return;
    const next = index + d;
    if (next >= 0 && next < shots.length) onIndex(next);
  }, [index, shots.length, onIndex]);

  const isWide = current ? wide[current.url!] : false;

  return (
    <Dialog.Root open={index !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay !bg-board/90 !backdrop-blur-sm" />
        <Dialog.Content
          className="fixed inset-0 z-50 flex flex-col focus:outline-none"
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') go(-1);
            if (e.key === 'ArrowRight') go(1);
          }}
        >
          <div className="flex items-center gap-3 px-6 py-4 text-board-ink">
            <Dialog.Title className="text-md font-semibold text-white">
              {current ? `Скриншот ${index! + 1} из ${shots.length}` : ''}
            </Dialog.Title>
            {current?.platform && <Tag tone="board" variant="solid" size="sm" className="bg-white/10">{PLATFORM_LABEL[current.platform]}</Tag>}
            <Dialog.Description className="sr-only">Просмотр доказательства. Стрелки влево и вправо — соседние кадры.</Dialog.Description>
            <Dialog.Close aria-label="Закрыть просмотр" className="ml-auto grid h-10 w-10 place-items-center rounded-md text-board-ink transition-colors hover:bg-white/10">
              <X size={20} />
            </Dialog.Close>
          </div>
          {current && (
            <div className="flex min-h-0 flex-1 items-center gap-4 px-4 pb-4 sm:px-6">
              <button type="button" onClick={() => go(-1)} disabled={index === 0} aria-label="Предыдущий" className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-25', shots.length < 2 && 'invisible')}>
                <ChevronLeft size={22} />
              </button>
              <div className="flex h-full min-w-0 flex-1 items-center justify-center">
                {isWide || current.deviceFramed ? (
                  <img src={current.url} alt={current.caption} className="max-h-full max-w-full rounded-lg object-contain shadow-overlay" />
                ) : (
                  <div className="h-full max-h-[78vh]" style={{ aspectRatio: current.platform === 'android' ? '360 / 800' : '390 / 844' }}>
                    <PhoneFrame platform={current.platform} className="h-full">
                      <ScreenshotImage src={current.url!} alt={current.caption} />
                    </PhoneFrame>
                  </div>
                )}
              </div>
              <button type="button" onClick={() => go(1)} disabled={index === shots.length - 1} aria-label="Следующий" className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-25', shots.length < 2 && 'invisible')}>
                <ChevronRight size={22} />
              </button>
            </div>
          )}
          {current && <p className="mx-auto max-w-[70ch] px-6 pb-6 text-center text-md text-board-ink">{current.caption}</p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface EvidenceViewerProps {
  evidence: Evidence[];
  /** Ширина превью телефона, px (по умолчанию 200). */
  thumbWidth?: number;
  className?: string;
}

/**
 * Доказательства находки.
 * Скриншоты — превью в рамке телефона (кроме deviceFramed и широких кадров), клик — полноэкранный просмотр;
 * видео — <video controls>; log/network/code — блок кода. Отсутствующие файлы — заглушка «Доказательство генерируется».
 * data-pw="evidence-viewer".
 */
export function EvidenceViewer({ evidence, thumbWidth = 200, className }: EvidenceViewerProps) {
  const screenshots = useMemo(() => evidence.filter((e) => e.kind === 'screenshot' && e.url), [evidence]);
  const videos = evidence.filter((e) => e.kind === 'video');
  const texts = evidence.filter((e) => e.kind === 'log' || e.kind === 'network' || e.kind === 'code');
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [wide, setWide] = useState<Record<string, boolean>>({});
  const markWide = (url: string) => setWide((w) => (w[url] ? w : { ...w, [url]: true }));

  if (evidence.length === 0) return null;

  return (
    <div className={cn('flex flex-col gap-5', className)} data-pw="evidence-viewer">
      {(screenshots.length > 0 || videos.length > 0) && (
        <div className="flex flex-wrap items-start gap-5">
          {screenshots.map((ev, i) => {
            const isWide = wide[ev.url!];
            const thumb = (
              <>
                <button
                  type="button"
                  onClick={() => setOpenIdx(i)}
                  aria-label={`Открыть скриншот: ${ev.caption}`}
                  className="peer block h-full w-full cursor-zoom-in focus-visible:outline-offset-4"
                >
                  <ScreenshotImage src={ev.url!} alt={ev.caption} fit={isWide || ev.deviceFramed ? 'contain' : 'cover'} onWide={() => markWide(ev.url!)} />
                </button>
                <span aria-hidden className="pointer-events-none absolute bottom-2.5 right-2.5 z-[2] grid h-8 w-8 place-items-center rounded-md bg-board/75 text-white opacity-0 transition-opacity peer-hover:opacity-100 peer-focus-visible:opacity-100">
                  <Maximize2 size={15} />
                </span>
              </>
            );
            return (
              <figure key={`s-${i}`} className="m-0 shrink-0" style={{ width: isWide ? Math.min(560, thumbWidth * 2.6) : thumbWidth }}>
                {/* Широкие кадры («Инспектор Preflight») и кадры с собственной рамкой (QA-сервис) — без второй рамки. */}
                {isWide || ev.deviceFramed ? <BareShot wide={isWide}>{thumb}</BareShot> : <PhoneFrame platform={ev.platform}>{thumb}</PhoneFrame>}
                <Caption ev={ev} icon={<ImageIcon size={14} />} />
              </figure>
            );
          })}
          {videos.map((ev, i) => <VideoEvidence key={`v-${i}`} ev={ev} width={thumbWidth} />)}
        </div>
      )}
      {texts.map((ev, i) => <TextEvidence key={`t-${i}`} ev={ev} />)}
      <Lightbox shots={screenshots} index={openIdx} onIndex={setOpenIdx} onClose={() => setOpenIdx(null)} wide={wide} />
    </div>
  );
}
