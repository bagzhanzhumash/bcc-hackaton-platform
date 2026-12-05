import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { CheckRun, Evidence, Finding, Platform } from '@preflight/shared';
import { EmptyState, EvidenceViewer, PLATFORM_LABEL, Segmented, SeverityBadge, plural } from '../../components';
import { sortFindings } from '../helpers';
import { ServiceTag } from '../ui';

type PlatformFilter = 'all' | Platform;
type KindFilter = 'all' | 'media' | 'text';

const KIND_OF: Record<Evidence['kind'], KindFilter> = { screenshot: 'media', video: 'media', log: 'text', network: 'text', code: 'text' };

function matchPlatform(ev: Evidence, f: Finding, p: PlatformFilter) {
  if (p === 'all') return true;
  return ev.platform ? ev.platform === p : f.platforms.includes(p);
}

export function EvidenceTab({ run, onOpenFinding }: { run: CheckRun; onOpenFinding: (f: Finding) => void }) {
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [kind, setKind] = useState<KindFilter>('all');

  const all = useMemo(() => run.findings.flatMap((f) => f.evidence.map((e) => ({ f, e }))), [run]);
  const countFor = (p: PlatformFilter, k: KindFilter) => all.filter(({ f, e }) => matchPlatform(e, f, p) && (k === 'all' || KIND_OF[e.kind] === k)).length;

  const groups = useMemo(
    () => sortFindings(run.findings)
      .map((f) => ({ f, ev: f.evidence.filter((e) => matchPlatform(e, f, platform) && (kind === 'all' || KIND_OF[e.kind] === kind)) }))
      .filter((g) => g.ev.length > 0),
    [run, platform, kind],
  );
  const total = groups.reduce((n, g) => n + g.ev.length, 0);

  return (
    <div className="flex flex-col gap-4" data-pw="tab-evidence">
      <div className="panel flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-sm font-semibold text-ink-2">Профиль</span>
          <Segmented
            size="sm"
            aria-label="Профиль"
            value={platform}
            onValueChange={setPlatform}
            options={[
              { value: 'all', label: 'Все', count: countFor('all', kind) },
              { value: 'ios', label: `${PLATFORM_LABEL.ios} 390×844`, count: countFor('ios', kind) },
              { value: 'android', label: `${PLATFORM_LABEL.android} 360×800`, count: countFor('android', kind) },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-sm font-semibold text-ink-2">Тип</span>
          <Segmented
            size="sm"
            aria-label="Тип доказательства"
            value={kind}
            onValueChange={setKind}
            options={[
              { value: 'all', label: 'Все' },
              { value: 'media', label: 'Скриншоты и видео' },
              { value: 'text', label: 'Журналы, трафик, код' },
            ]}
          />
        </div>
        <span className="tabular ml-auto text-sm text-ink-3">{total} {plural(total, ['доказательство', 'доказательства', 'доказательств'])}</span>
      </div>

      {groups.length === 0 ? (
        <div className="panel">
          <EmptyState
            type="nothing-found"
            title="Нет доказательств под этот фильтр"
            description="Выберите другой профиль или тип."
            size="sm"
            actionLabel="Показать все"
            onAction={() => { setPlatform('all'); setKind('all'); }}
          />
        </div>
      ) : (
        groups.map(({ f, ev }) => (
          <section key={f.id} className="panel overflow-hidden" data-pw={`evidence-${f.id}`}>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 py-3">
              <SeverityBadge severity={f.severity} size="xs" />
              <ServiceTag service={f.service} />
              <h3 className="min-w-0 flex-1 text-md font-semibold leading-[22px]">{f.title}</h3>
              <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-cobalt hover:text-cobalt-hover" onClick={() => onOpenFinding(f)}>
                К находке <ChevronRight size={15} />
              </button>
            </header>
            <div className="p-5">
              <EvidenceViewer evidence={ev} />
            </div>
          </section>
        ))
      )}
    </div>
  );
}
