import { useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Check, FileCode2, Globe, Globe2, KeyRound, Package, PackageCheck, RefreshCw, Search, ServerCog, ShieldCheck } from 'lucide-react';
import type { SourceType } from '@preflight/shared';
import { api, errorMessage } from '../../api/client';
import { Button, Callout, Field, Input, Progress, RadioCards, Segmented, cn, formatDate } from '../../components';
import { CopyValue } from '../ui';
import { domainOf, type WizardForm } from './form';
import type { StepProps } from './StepApp';

const PACKAGE_MB = 2.8;
const PACKAGE_LIMIT_MB = 4;

/** Этап процедуры подтверждения: номер (это настоящая последовательность), заголовок, содержимое. */
function Stage({ n, title, state, children, last }: { n: number; title: string; state: 'done' | 'active' | 'todo'; children?: ReactNode; last?: boolean }) {
  return (
    <li className="relative flex gap-4">
      {!last && <span aria-hidden className={cn('absolute left-[15px] top-9 bottom-0 w-px', state === 'done' ? 'bg-ok/50' : 'bg-line')} />}
      <span
        className={cn(
          'tabular relative z-[1] grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold',
          state === 'done' && 'bg-ok text-white',
          state === 'active' && 'bg-cobalt text-white',
          state === 'todo' && 'bg-surface text-ink-3 ring-1 ring-line-strong',
        )}
      >
        {state === 'done' ? <Check size={16} strokeWidth={3} /> : n}
      </span>
      <div className={cn('min-w-0 flex-1', last ? 'pb-0' : 'pb-6')}>
        <p className={cn('pt-1 text-md font-semibold', state === 'todo' ? 'text-ink-3' : 'text-ink')}>{title}</p>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </li>
  );
}

function OwnershipBlock({ form, set, error }: { form: WizardForm; set: (p: Partial<WizardForm>) => void; error?: string }) {
  const domain = domainOf(form.h5Url);
  const own = form.ownership && form.ownership.domain === domain ? form.ownership : null;
  const [method, setMethod] = useState<'file' | 'dns'>('file');
  const [loadingToken, setLoadingToken] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);

  const getToken = async () => {
    if (!domain) return;
    setLoadingToken(true);
    setApiError(null);
    setNotFound(null);
    try {
      const r = await api.ownershipToken(domain);
      set({ ownership: { domain, token: r.token, fileUrl: r.fileUrl, dnsRecord: r.dnsRecord, verified: false } });
    } catch (e) {
      setApiError(errorMessage(e, 'Сервис недоступен'));
    } finally {
      setLoadingToken(false);
    }
  };

  const verify = async () => {
    if (!own || !domain) return;
    setVerifying(true);
    setApiError(null);
    setNotFound(null);
    try {
      const r = await api.verifyOwnership(domain, own.token);
      if (r.verified) set({ ownership: { ...own, verified: true, method: r.method, checkedAt: r.checkedAt } });
      else setNotFound(r.reason ?? 'Мы не нашли код ни в файле, ни в DNS.');
    } catch (e) {
      setApiError(errorMessage(e, 'Сервис недоступен'));
    } finally {
      setVerifying(false);
    }
  };

  const showError = error && !own?.verified;

  return (
    <section
      id="ownership"
      data-pw="ownership-block"
      className={cn('rounded-lg border bg-surface', showError ? 'border-critical/50' : own?.verified ? 'border-ok/40' : 'border-line')}
    >
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-md', own?.verified ? 'bg-ok-soft text-ok' : 'bg-cobalt-soft text-cobalt')}>
          <ShieldCheck size={18} />
        </span>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">Подтверждение владения доменом</h3>
          <p className="mt-0.5 max-w-[68ch] text-sm text-ink-2">
            Мы запускаем агентов и сканеры против указанного адреса. Без подтверждения владения сервис стал бы инструментом атаки
            на чужие сайты, поэтому проверяем только ваши домены.
          </p>
        </div>
      </header>

      <div className="px-5 py-5">
        {!domain && (
          <p className="flex items-center gap-2 text-base text-ink-3">
            <Globe2 size={16} />
            Укажите ссылку на тест-стенд выше — после этого появится код подтверждения.
          </p>
        )}

        {domain && own?.verified && (
          <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }}>
            <Callout tone="ok" title={`Владение доменом ${domain} подтверждено`} data-pw="ownership-verified">
              Способ: {own.method === 'dns' ? 'DNS-запись' : 'файл на сайте'}, {formatDate(own.checkedAt)}. Подтверждение действует для всех следующих версий.
            </Callout>
          </motion.div>
        )}

        {domain && !own?.verified && (
          <ol>
            <Stage n={1} title="Получите код подтверждения" state={own ? 'done' : 'active'}>
              {own ? (
                <div className="max-w-md">
                  <CopyValue value={own.token} label="Код подтверждения" pw="ownership-token" />
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-base text-ink-2">Домен <b className="font-mono text-sm font-semibold text-ink">{domain}</b></span>
                  <Button variant="primary" iconLeft={<KeyRound size={16} />} loading={loadingToken} onClick={getToken} data-pw="ownership-get-token">
                    Получить код подтверждения
                  </Button>
                </div>
              )}
            </Stage>
            <Stage n={2} title="Разместите код на домене" state={own ? 'active' : 'todo'}>
              {own && (
                <div className="space-y-3">
                  <Segmented<'file' | 'dns'>
                    value={method}
                    onValueChange={setMethod}
                    size="sm"
                    aria-label="Способ подтверждения"
                    options={[
                      { value: 'file', label: <><FileCode2 size={14} />Файл на сайте</> },
                      { value: 'dns', label: <><ServerCog size={14} />DNS TXT-запись</> },
                    ]}
                  />
                  {method === 'file' ? (
                    <div className="space-y-2">
                      <p className="text-base text-ink-2">Создайте файл по адресу ниже и вставьте в него код одной строкой. Файл должен открываться без авторизации.</p>
                      <CopyValue value={own.fileUrl} label="Адрес файла" />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-base text-ink-2">Добавьте TXT-запись в настройках DNS домена. Обновление может занять до часа.</p>
                      <CopyValue value={own.dnsRecord} label="TXT-запись" />
                    </div>
                  )}
                  <p className="text-sm text-ink-3">Достаточно любого из двух способов.</p>
                </div>
              )}
            </Stage>
            <Stage n={3} title="Проверьте размещение" state={own ? 'active' : 'todo'} last>
              {own && (
                <div className="space-y-3">
                  {notFound && (
                    <Callout tone="warning" title="Код пока не найден" data-pw="ownership-not-found">
                      {notFound} Проверьте, что файл открывается по ссылке без авторизации, или подождите, пока обновится DNS, и попробуйте снова.
                    </Callout>
                  )}
                  <div className="flex flex-wrap items-center gap-3">
                    <Button variant="primary" iconLeft={<Search size={16} />} loading={verifying} onClick={verify} data-pw="ownership-verify">
                      Проверить
                    </Button>
                    <Button variant="ghost" size="sm" iconLeft={<RefreshCw size={14} />} onClick={getToken} disabled={loadingToken}>Получить новый код</Button>
                  </div>
                </div>
              )}
            </Stage>
          </ol>
        )}

        {apiError && (
          <Callout tone="danger" title="Сервис подтверждения недоступен" className="mt-4">
            Попробуйте ещё раз через минуту. {apiError}
          </Callout>
        )}
        {showError && <p role="alert" className="mt-4 text-sm font-medium text-critical-ink">{error}</p>}
      </div>
    </section>
  );
}

function MpaasBlock({ form, set, errors }: StepProps) {
  const [searching, setSearching] = useState(false);
  const idValid = /^[A-Za-z0-9_-]{6,}$/.test(form.mpaasAppId.trim());

  const find = () => {
    setSearching(true);
    // Мок: пакет «находится» в консоли mPaaS через короткую паузу.
    window.setTimeout(() => { set({ mpaasPackageFound: true }); setSearching(false); }, 900);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Field
          className="flex-1"
          label="ID мини-приложения в консоли mPaaS"
          required
          error={errors.mpaasAppId}
          hint="Например, 2026120500001234 — в разделе «Мини-программы» консоли"
        >
          {(p) => (
            <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="mpaasAppId" className="font-mono"
              value={form.mpaasAppId} onChange={(e) => set({ mpaasAppId: e.target.value, mpaasPackageFound: false })} data-pw="field-mpaasAppId" />
          )}
        </Field>
        {!form.mpaasPackageFound && (
          <Button variant="primary" className="sm:mt-[28px]" iconLeft={<Package size={16} />} loading={searching} disabled={!idValid} onClick={find} data-pw="mpaas-find">
            Найти пакет
          </Button>
        )}
      </div>
      {form.mpaasPackageFound && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="rounded-lg border border-ok/40 bg-ok-soft/40 p-4"
          data-pw="mpaas-package"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-md font-semibold text-ok-ink"><PackageCheck size={18} />Пакет найден в консоли mPaaS</span>
            <span className="text-sm text-ink-3">Заберём его сами при запуске проверки</span>
          </div>
          <div className="mt-4">
            <div className="mb-1.5 flex justify-between text-sm">
              <span className="font-medium text-ink">Размер пакета</span>
              <span className="tabular text-ink-2">{PACKAGE_MB.toLocaleString('ru-RU')} МБ из {PACKAGE_LIMIT_MB} МБ</span>
            </div>
            <Progress value={(PACKAGE_MB / PACKAGE_LIMIT_MB) * 100} tone="ok" label="Размер пакета" />
            <p className="mt-1.5 text-sm text-ink-3">Лимит супераппа для мини-приложения — 4 МБ</p>
          </div>
        </motion.div>
      )}
      {errors.mpaasPackage && !form.mpaasPackageFound && <p role="alert" className="text-sm font-medium text-critical-ink">{errors.mpaasPackage}</p>}
    </div>
  );
}

export function StepSource({ form, set, errors }: StepProps) {
  return (
    <div className="space-y-6">
      <RadioCards<SourceType>
        value={form.sourceType}
        onValueChange={(sourceType) => set({ sourceType })}
        aria-label="Источник мини-приложения"
        options={[
          { value: 'h5', label: 'H5 — веб-версия', icon: <Globe size={17} />, description: 'Ссылка на сервис на вашем тест-стенде. Нужно подтвердить владение доменом.', 'data-pw': 'source-h5' },
          { value: 'mpaas', label: 'mPaaS — пакет', icon: <Package size={17} />, description: 'ID мини-приложения в консоли mPaaS. Пакет платформа заберёт сама.', 'data-pw': 'source-mpaas' },
        ]}
      />

      {form.sourceType === 'h5' ? (
        <div className="space-y-5">
          <Field
            label="Ссылка на тест-стенд"
            required
            error={errors.h5Url}
            hint="Например, https://coffee-go.demo.bcc.kz. Проверка идёт только на тестовом окружении."
          >
            {(p) => (
              <Input
                id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="h5Url" inputMode="url" className="font-mono text-base"
                leading={<Globe size={16} />}
                value={form.h5Url}
                onChange={(e) => {
                  const value = e.target.value;
                  const nextDomain = domainOf(value);
                  set({ h5Url: value, ownership: form.ownership && form.ownership.domain === nextDomain ? form.ownership : null });
                }}
                data-pw="field-h5Url"
              />
            )}
          </Field>
          <OwnershipBlock form={form} set={set} error={errors.ownership} />
        </div>
      ) : (
        <MpaasBlock form={form} set={set} errors={errors} />
      )}
    </div>
  );
}
