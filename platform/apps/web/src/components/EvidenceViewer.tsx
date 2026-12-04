import { useEffect, useMemo, useState } from 'react';
import { ModalV2, Tag } from 'bcc-design';
import type { Evidence, Platform } from '@preflight/shared';
import { PLATFORM_LABEL } from './format';
import { CodeBlock } from './CodeBlock';
import { IconChevronLeft, IconChevronRight, IconCode, IconExpand, IconGlobe, IconImage, IconPlay, IconTerminal } from './icons';

/** Заглушка: файл доказательства ещё не записан (404 / SPA-фолбэк). */
function EvidencePending({ kind }: { kind: 'screenshot' | 'video' | 'text' }) {
  return (
    <div className="pf-ev__pending" data-pw="evidence-pending">
      <span className="pf-spin" />
      <b>Доказательство генерируется</b>
      <span>{kind === 'video' ? 'Видео появится после прогона' : kind === 'screenshot' ? 'Скриншот появится после прогона' : 'Файл появится после прогона'}</span>
    </div>
  );
}

function PhoneFrame({ platform, children }: { platform?: Platform; children: React.ReactNode }) {
  return (
    <div className={`pf-phone ${platform === 'android' ? 'pf-phone--android' : ''}`}>
      <div className="pf-phone__screen">
        <span className="pf-phone__notch" />
        {children}
      </div>
    </div>
  );
}

function Caption({ ev, icon }: { ev: Evidence; icon: React.ReactNode }) {
  return (
    <div className="pf-ev__cap">
      <div className="pf-ev__cap-meta">
        <span style={{ color: 'var(--b-color-icon-neutral-weak-600)', display: 'inline-flex' }}>{icon}</span>
        {ev.platform && <Tag size="xs" color="neutral" type="secondary">{PLATFORM_LABEL[ev.platform]}</Tag>}
      </div>
      {ev.caption}
    </div>
  );
}

/** Скриншот с проверкой загрузки: при ошибке — заглушка вместо битой картинки. */
function ScreenshotImage({ src, alt, onFailed, onWide }: { src: string; alt: string; onFailed?: () => void; onWide?: () => void }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (failed) return <EvidencePending kind="screenshot" />;
  return (
    <img
      className="pf-phone__img"
      src={src}
      alt={alt}
      loading="lazy"
      onLoad={(e) => { const img = e.currentTarget; if (img.naturalWidth > img.naturalHeight * 1.2) onWide?.(); }}
      onError={() => { setFailed(true); onFailed?.(); }}
    />
  );
}

function VideoEvidence({ ev }: { ev: Evidence }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [ev.url]);
  return (
    <div className="pf-ev__item pf-ev__item--video">
      {(() => {
        const body = failed || !ev.url ? (
          <EvidencePending kind="video" />
        ) : (
          <video className="pf-phone__video" src={ev.url} controls preload="metadata" playsInline onError={() => setFailed(true)} />
        );
        // Запись симулятора уже с рамкой устройства — без второй рамки.
        return ev.deviceFramed ? <div className="pf-shot pf-shot--device">{body}</div> : <PhoneFrame platform={ev.platform}>{body}</PhoneFrame>;
      })()}
      <Caption ev={ev} icon={<IconPlay size={14} />} />
    </div>
  );
}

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

  const icon = ev.kind === 'network' ? <IconGlobe size={16} /> : ev.kind === 'code' ? <IconCode size={16} /> : <IconTerminal size={16} />;
  const label = ev.kind === 'network' ? 'Сетевой журнал' : ev.kind === 'code' ? 'Код' : 'Журнал';

  return (
    <div className="pf-ev__text">
      <div className="pf-ev__text-head">
        <span style={{ display: 'inline-flex', color: 'var(--b-color-icon-neutral-weak-600)' }}>{icon}</span>
        <b style={{ fontWeight: 600, color: 'var(--b-color-text-neutral-strong-900)' }}>{label}</b>
        <span>· {ev.caption}</span>
        {ev.platform && <Tag size="xs" color="neutral" type="secondary">{PLATFORM_LABEL[ev.platform]}</Tag>}
      </div>
      {state === 'ok' && text !== null ? (
        <CodeBlock code={text} plain />
      ) : (
        <div className="pf-panel" style={{ height: 96, overflow: 'hidden', borderRadius: 12, boxShadow: 'none' }}>
          <EvidencePending kind="text" />
        </div>
      )}
    </div>
  );
}

export interface EvidenceViewerProps {
  evidence: Evidence[];
  className?: string;
}

/**
 * Доказательства находки.
 * Скриншоты — превью в «рамке телефона» (клик — полноэкранный просмотр в ModalV2 со стрелками),
 * видео — <video controls> в рамке, log/network/code — моноширинный блок.
 * Отсутствующие файлы (404, ещё генерируются) — аккуратная заглушка «Доказательство генерируется».
 */
export function EvidenceViewer({ evidence, className }: EvidenceViewerProps) {
  const screenshots = useMemo(() => evidence.filter((e) => e.kind === 'screenshot' && e.url), [evidence]);
  const videos = evidence.filter((e) => e.kind === 'video');
  const texts = evidence.filter((e) => e.kind === 'log' || e.kind === 'network' || e.kind === 'code');
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [wideUrls, setWideUrls] = useState<Record<string, boolean>>({});
  const markWide = (url: string) => setWideUrls((w) => (w[url] ? w : { ...w, [url]: true }));

  if (evidence.length === 0) return null;
  const current = openIdx !== null ? screenshots[openIdx] : undefined;
  const currentWide = !!current && !!wideUrls[current.url!];

  return (
    <div className={`pf-ev ${className ?? ''}`} data-pw="evidence-viewer">
      {(screenshots.length > 0 || videos.length > 0) && (
        <div className="pf-ev__media">
          {screenshots.map((ev, i) => {
            const wide = wideUrls[ev.url!];
            const inner = (
              <>
                <button type="button" className="pf-phone__btn" onClick={() => setOpenIdx(i)} aria-label={`Открыть скриншот: ${ev.caption}`}>
                  <ScreenshotImage src={ev.url!} alt={ev.caption} onWide={() => markWide(ev.url!)} />
                </button>
                <span className="pf-phone__zoom"><IconExpand size={16} /></span>
              </>
            );
            return (
              <div className={`pf-ev__item ${wide ? 'pf-ev__item--wide' : ''}`} key={`s-${i}`}>
                {/* Широкие кадры («Инспектор Preflight») — без рамки телефона, иначе их не прочитать. */}
                {/* Кадры с собственной рамкой устройства (QA-сервис в BCCGalaxy) — тоже без второй рамки. */}
                {wide || ev.deviceFramed ? <div className={`pf-shot ${!wide ? 'pf-shot--device' : ''}`}>{inner}</div> : <PhoneFrame platform={ev.platform}>{inner}</PhoneFrame>}
                <Caption ev={ev} icon={<IconImage size={14} />} />
              </div>
            );
          })}
          {videos.map((ev, i) => <VideoEvidence key={`v-${i}`} ev={ev} />)}
        </div>
      )}
      {texts.map((ev, i) => <TextEvidence key={`t-${i}`} ev={ev} />)}

      <ModalV2
        open={openIdx !== null}
        onClose={() => setOpenIdx(null)}
        type="custom"
        title={current ? `Скриншот ${openIdx! + 1} из ${screenshots.length}` : ''}
        description={current?.platform ? PLATFORM_LABEL[current.platform] : undefined}
        width={currentWide ? 1100 : 720}
        maxWidth="92vw"
      >
        {current && (
          <div>
            <div className="pf-viewer">
              <button type="button" className="pf-viewer__nav" style={{ visibility: screenshots.length > 1 ? 'visible' : 'hidden' }} disabled={openIdx === 0} onClick={() => setOpenIdx((i) => (i ?? 0) - 1)} aria-label="Предыдущий">
                <IconChevronLeft />
              </button>
              <div className="pf-viewer__stage">
                {currentWide ? (
                  <div className="pf-viewer__wide"><ScreenshotImage src={current.url!} alt={current.caption} /></div>
                ) : (
                  <div className="pf-viewer__phone">
                    <PhoneFrame platform={current.platform}>
                      <ScreenshotImage src={current.url!} alt={current.caption} onWide={() => markWide(current.url!)} />
                    </PhoneFrame>
                  </div>
                )}
              </div>
              <button type="button" className="pf-viewer__nav" style={{ visibility: screenshots.length > 1 ? 'visible' : 'hidden' }} disabled={openIdx === screenshots.length - 1} onClick={() => setOpenIdx((i) => (i ?? 0) + 1)} aria-label="Следующий">
                <IconChevronRight />
              </button>
            </div>
            <p className="pf-viewer__caption">{current.caption}</p>
          </div>
        )}
      </ModalV2>
    </div>
  );
}
