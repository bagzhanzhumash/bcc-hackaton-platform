import { useState } from 'react';
import { Alert, Button, Input, ProgressBar, Radio } from 'bcc-design';
import type { SourceType } from '@preflight/shared';
import { api } from '../../api/client';
import { formatDate, IconCheckCircle, IconGlobe, IconLock, IconPhone } from '../../components';
import { domainOf, type FieldErrors, type WizardForm } from './form';
import { ChoiceCard, CopyValue, StepIntro } from './ui';

const PACKAGE_MB = 2.8;
const PACKAGE_LIMIT_MB = 4;

function OwnershipBlock({ form, set, error }: { form: WizardForm; set: (p: Partial<WizardForm>) => void; error?: string }) {
  const domain = domainOf(form.h5Url);
  const own = form.ownership && form.ownership.domain === domain ? form.ownership : null;
  const [loadingToken, setLoadingToken] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const getToken = async () => {
    if (!domain) return;
    setLoadingToken(true);
    setApiError(null);
    setNotFound(false);
    try {
      const r = await api.ownershipToken(domain);
      set({ ownership: { domain, token: r.token, fileUrl: r.fileUrl, dnsRecord: r.dnsRecord, verified: false } });
    } catch (e) {
      setApiError(e instanceof Error ? e.message : 'Сервис недоступен');
    } finally {
      setLoadingToken(false);
    }
  };

  const verify = async () => {
    if (!own || !domain) return;
    setVerifying(true);
    setApiError(null);
    setNotFound(false);
    try {
      const r = await api.verifyOwnership(domain, own.token);
      if (r.verified) set({ ownership: { ...own, verified: true, method: r.method, checkedAt: r.checkedAt } });
      else setNotFound(true);
    } catch (e) {
      setApiError(e instanceof Error ? e.message : 'Сервис недоступен');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <section className={`pp-ownership ${error && !own?.verified ? 'pp-ownership--error' : ''}`} id="ownership" data-pw="ownership-block">
      <div className="pp-ownership__head">
        <span className="pp-ownership__icon"><IconLock size={20} /></span>
        <div>
          <h3 className="pp-ownership__title">Подтверждение владения доменом</h3>
          <p className="pp-ownership__text">
            Мы запускаем агентов и сканеры против указанного адреса. Без подтверждения владения сервис стал бы
            инструментом атаки на чужие сайты, поэтому проверяем только ваши домены.
          </p>
        </div>
      </div>

      {!domain && <p className="pf-muted pp-ownership__placeholder">Укажите ссылку на тест-стенд выше — после этого появится код подтверждения.</p>}

      {domain && own?.verified && (
        <Alert autoCloseDelay={null} variant="success" title={`Владение доменом ${domain} подтверждено`} fullWidth disableTruncate data-pw="ownership-verified">
          Способ: {own.method === 'dns' ? 'DNS-запись' : 'файл на сайте'} · {formatDate(own.checkedAt)}. Подтверждение действует для всех следующих версий.
        </Alert>
      )}

      {domain && !own && (
        <div className="pp-row-between">
          <span>Домен: <strong className="pf-mono">{domain}</strong></span>
          <Button view="accentSecondary" size="m" loading={loadingToken} onClick={getToken} data-pw="ownership-get-token">
            Получить код подтверждения
          </Button>
        </div>
      )}

      {domain && own && !own.verified && (
        <>
          <div>
            <p className="pf-section-label">Ваш код</p>
            <CopyValue value={own.token} label="Код подтверждения" pw="ownership-token" />
          </div>
          <p className="pp-ownership__text" style={{ margin: 0 }}>Разместите код одним из способов — достаточно любого:</p>
          <div className="pp-grid-2 pp-grid-2--top">
            <div className="pp-method">
              <p className="pp-method__title"><span className="pp-method__num">1</span>Файл на сайте</p>
              <p className="pp-method__text">Создайте файл по адресу и вставьте в него код одной строкой:</p>
              <CopyValue value={own.fileUrl} label="Адрес файла" />
            </div>
            <div className="pp-method">
              <p className="pp-method__title"><span className="pp-method__num">2</span>DNS TXT-запись</p>
              <p className="pp-method__text">Добавьте TXT-запись в настройках DNS домена. Обновление может занять до часа.</p>
              <CopyValue value={own.dnsRecord} label="TXT-запись" />
            </div>
          </div>
          {notFound && (
            <Alert autoCloseDelay={null} variant="warning" title="Код пока не найден" fullWidth disableTruncate data-pw="ownership-not-found">
              Мы не нашли код ни в файле, ни в DNS. Проверьте, что файл открывается по ссылке без авторизации, или подождите,
              пока обновится DNS, и попробуйте снова.
            </Alert>
          )}
          <div className="pp-row-between">
            <Button view="link" size="s" onClick={getToken} disabled={loadingToken}>Получить новый код</Button>
            <Button view="accentPrimary" size="m" loading={verifying} onClick={verify} data-pw="ownership-verify">
              Проверить
            </Button>
          </div>
        </>
      )}

      {apiError && (
        <Alert autoCloseDelay={null} variant="error" title="Сервис подтверждения недоступен" fullWidth disableTruncate>
          Попробуйте ещё раз через минуту. ({apiError})
        </Alert>
      )}
      {error && !own?.verified && <p className="pp-field-error" role="alert">{error}</p>}
    </section>
  );
}

function MpaasBlock({ form, set, errors }: { form: WizardForm; set: (p: Partial<WizardForm>) => void; errors: FieldErrors }) {
  const [searching, setSearching] = useState(false);
  const idValid = /^[A-Za-z0-9_-]{6,}$/.test(form.mpaasAppId.trim());

  const find = () => {
    setSearching(true);
    // Мок: пакет «находится» в консоли mPaaS через короткую паузу.
    window.setTimeout(() => { set({ mpaasPackageFound: true }); setSearching(false); }, 900);
  };

  return (
    <div className="pf-stack">
      <div className="pp-row-top">
        <div style={{ flex: 1 }}>
          <Input
            label="ID мини-приложения в консоли mPaaS"
            name="mpaasAppId"
            value={form.mpaasAppId}
            onChange={(_, { value }) => set({ mpaasAppId: value, mpaasPackageFound: false })}
            error={errors.mpaasAppId}
            hint={errors.mpaasAppId ? undefined : 'Например, 2026120500001234 — в разделе «Мини-программы» консоли'}
            preserveCaptionSpace
            fullWidth
            data-pw="field-mpaasAppId"
          />
        </div>
        {!form.mpaasPackageFound && (
          <Button view="accentSecondary" size="l" loading={searching} disabled={!idValid} onClick={find} data-pw="mpaas-find">
            Найти пакет
          </Button>
        )}
      </div>
      {form.mpaasPackageFound && (
        <div className="pp-package" data-pw="mpaas-package">
          <div className="pp-row-between">
            <span className="pp-package__title"><IconCheckCircle size={18} />Пакет найден в консоли mPaaS</span>
            <span className="pf-muted" style={{ fontSize: 13 }}>Заберём его сами при запуске проверки</span>
          </div>
          <ProgressBar
            progress={Math.round((PACKAGE_MB / PACKAGE_LIMIT_MB) * 100)}
            type="success"
            title="Размер пакета"
            valueDisplay={`${PACKAGE_MB.toLocaleString('ru-RU')} МБ из ${PACKAGE_LIMIT_MB} МБ`}
            caption="Лимит супераппа для мини-приложения — 4 МБ"
          />
        </div>
      )}
      {errors.mpaasPackage && !form.mpaasPackageFound && <p className="pp-field-error" role="alert">{errors.mpaasPackage}</p>}
    </div>
  );
}

export function StepSource({ form, set, errors }: { form: WizardForm; set: (patch: Partial<WizardForm>) => void; errors: FieldErrors }) {
  const choose = (sourceType: SourceType) => set({ sourceType });
  return (
    <div className="pp-step">
      <StepIntro title="Откуда взять мини-приложение" text="Выберите, как вы публикуете сервис в супераппе. Это можно поменять до отправки." />
      <div className="pp-grid-2" role="radiogroup" aria-label="Источник мини-приложения">
        <ChoiceCard
          selected={form.sourceType === 'h5'}
          onSelect={() => choose('h5')}
          control={<Radio name="source" value="h5" checked={form.sourceType === 'h5'} onChange={() => choose('h5')} aria-label="H5" />}
          title={<><IconGlobe size={18} /> H5 — веб-версия</>}
          description="Ссылка на сервис на вашем тест-стенде. Нужно подтвердить владение доменом."
          pw="source-h5"
        />
        <ChoiceCard
          selected={form.sourceType === 'mpaas'}
          onSelect={() => choose('mpaas')}
          control={<Radio name="source" value="mpaas" checked={form.sourceType === 'mpaas'} onChange={() => choose('mpaas')} aria-label="mPaaS" />}
          title={<><IconPhone size={18} /> mPaaS — пакет</>}
          description="ID мини-приложения в консоли mPaaS. Пакет платформа заберёт сама."
          pw="source-mpaas"
        />
      </div>

      {form.sourceType === 'h5' ? (
        <div className="pf-stack">
          <Input
            label="Ссылка на тест-стенд"
            name="h5Url"
            type="text"
            inputMode="url"
            value={form.h5Url}
            onChange={(_, { value }) => {
              const nextDomain = domainOf(value);
              set({ h5Url: value, ownership: form.ownership && form.ownership.domain === nextDomain ? form.ownership : null });
            }}
            error={errors.h5Url}
            hint={errors.h5Url ? undefined : 'Например, https://coffee-go.demo.bcc.kz. Проверка идёт только на тестовом окружении.'}
            preserveCaptionSpace
            fullWidth
            data-pw="field-h5Url"
          />
          <OwnershipBlock form={form} set={set} error={errors.ownership} />
        </div>
      ) : (
        <MpaasBlock form={form} set={set} errors={errors} />
      )}
    </div>
  );
}
