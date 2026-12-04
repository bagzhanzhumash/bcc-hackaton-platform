import { useMemo, useState } from 'react';
import { Chip } from 'bcc-design';
import type { CheckRun, Evidence, Finding, Platform } from '@preflight/shared';
import { EvidenceViewer, EmptyState, SeverityTag, PLATFORM_LABEL, IconChevronRight } from '../../components';
import { sortFindings } from '../helpers';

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

  const groups = useMemo(
    () => sortFindings(run.findings)
      .map((f) => ({ f, ev: f.evidence.filter((e) => matchPlatform(e, f, platform) && (kind === 'all' || KIND_OF[e.kind] === kind)) }))
      .filter((g) => g.ev.length > 0),
    [run, platform, kind],
  );
  const total = groups.reduce((n, g) => n + g.ev.length, 0);

  const chip = <T extends string>(cur: T, val: T, set: (v: T) => void, label: string) => (
    <Chip key={val} size="s" clickable variant={cur === val ? 'active' : 'inactive'} checked={cur === val} onClick={() => set(val)}>{label}</Chip>
  );

  return (
    <div className="rv-tab-stack" data-pw="tab-evidence">
      <div className="pf-panel rv-ev-filter">
        <div className="pf-row" role="group" aria-label="Профиль">
          <span className="rv-ev-filter__label">Профиль</span>
          {chip(platform, 'all', setPlatform, 'Все')}
          {chip(platform, 'ios', setPlatform, `${PLATFORM_LABEL.ios} 390×844`)}
          {chip(platform, 'android', setPlatform, `${PLATFORM_LABEL.android} 360×800`)}
        </div>
        <div className="pf-row" role="group" aria-label="Тип">
          <span className="rv-ev-filter__label">Тип</span>
          {chip(kind, 'all', setKind, 'Все')}
          {chip(kind, 'media', setKind, 'Скриншоты и видео')}
          {chip(kind, 'text', setKind, 'Журналы, трафик, код')}
        </div>
        <span className="rv-ev-filter__total">{total} шт.</span>
      </div>

      {groups.length === 0 ? (
        <div className="pf-panel"><EmptyState type="nothing-found" title="Нет доказательств под этот фильтр" description="Выберите другой профиль или тип." size="s" /></div>
      ) : (
        groups.map(({ f, ev }) => (
          <section key={f.id} className="pf-panel rv-ev-group" data-pw={`evidence-${f.id}`}>
            <header className="rv-ev-group__head">
              <SeverityTag severity={f.severity} />
              <h3 className="rv-ev-group__title">{f.title}</h3>
              <span className="rv-fline__svc">{f.service === 'security' ? 'ИБ' : 'QA'}</span>
              <button type="button" className="rv-link rv-ev-group__go" onClick={() => onOpenFinding(f)}>
                К находке <IconChevronRight size={16} />
              </button>
            </header>
            <EvidenceViewer evidence={ev} />
          </section>
        ))
      )}
    </div>
  );
}
