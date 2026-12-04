import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, StepperDesktop, useSnackbar } from 'bcc-design';
import type { StepperDesktopItem } from 'bcc-design';
import { api } from '../../api/client';
import { PageHeader, formatTime, IconBulb, IconClock, IconLock, IconShield } from '../../components';
import { DRAFT_KEY, readJson, removeKey, writeJson } from '../storage';
import {
  DEMO_FORM, EMPTY_FORM, STEPS, hasMeaningfulInput, toCreateInput, toDraft, validateStep,
  type StepId, type WizardForm,
} from './form';
import { StepApp } from './StepApp';
import { StepSource } from './StepSource';
import { StepEnv } from './StepEnv';
import { StepScenarios } from './StepScenarios';
import { StepReview } from './StepReview';

interface StoredDraft { form: WizardForm; step: number; savedAt: string }

const TIPS: Record<StepId, { icon: ReactNode; title: string; text: ReactNode }[]> = {
  app: [
    { icon: <IconBulb size={18} />, title: 'Пишите для клиента', text: 'Описание попадёт в каталог супераппа. Коротко: что умеет сервис и чем полезен.' },
    { icon: <IconClock size={18} />, title: 'Версия = прогон', text: 'Каждая подача — новая версия. Номер должен расти: 1.0.3 → 1.0.4.' },
  ],
  source: [
    { icon: <IconLock size={18} />, title: 'Только тестовый стенд', text: 'Агенты будут оформлять заказы и вызывать оплату. Не указывайте боевой адрес.' },
    { icon: <IconShield size={18} />, title: 'Зачем подтверждать домен', text: 'Чтобы никто не мог натравить проверку на чужой сайт. Один раз на домен.' },
  ],
  env: [
    { icon: <IconShield size={18} />, title: 'Изоляция клиентов', text: 'Клиент A создаёт заказ, клиент B пытается его открыть. Утечка между клиентами — критичная находка.' },
    { icon: <IconLock size={18} />, title: 'Пароли не храним', text: 'Они нужны только на время прогона и стираются сразу после него.' },
  ],
  scenarios: [
    { icon: <IconBulb size={18} />, title: 'Чем конкретнее, тем лучше', text: 'Указывайте и результат: «отменить заказ — деньги вернулись». Так агенты поймут, что считать успехом.' },
    { icon: <IconClock size={18} />, title: 'Сколько ждать', text: 'Обычно автопроверка занимает 15–20 минут. В демо она ускорена.' },
  ],
  review: [
    { icon: <IconClock size={18} />, title: 'Что будет дальше', text: 'Автопроверка → ревью сотрудником банка → решение. Статус виден в «Моих заявках».' },
    { icon: <IconShield size={18} />, title: 'Решение принимает человек', text: 'Платформа только находит проблемы. Окончательное решение — за проверяющим банка.' },
  ],
};

export default function WizardPage() {
  const navigate = useNavigate();
  const snackbar = useSnackbar();
  const stored = useMemo(() => readJson<StoredDraft>(DRAFT_KEY), []);
  const [form, setForm] = useState<WizardForm>(() => ({ ...EMPTY_FORM, ...(stored?.form ?? {}) }));
  const [step, setStep] = useState<number>(() => Math.min(Math.max(stored?.step ?? 0, 0), STEPS.length - 1));
  const [attempted, setAttempted] = useState<Set<StepId>>(new Set());
  const [savedAt, setSavedAt] = useState<string | null>(stored?.savedAt ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const restored = useRef(Boolean(stored));

  const stepId = STEPS[step].id;
  const errors = attempted.has(stepId) ? validateStep(stepId, form) : {};
  const hasErrors = Object.keys(errors).length > 0;

  // Черновик сохраняется с задержкой и без паролей.
  useEffect(() => {
    if (!hasMeaningfulInput(form)) return;
    const t = window.setTimeout(() => {
      const at = new Date().toISOString();
      if (writeJson(DRAFT_KEY, { form: toDraft(form), step, savedAt: at } satisfies StoredDraft)) setSavedAt(at);
    }, 500);
    return () => window.clearTimeout(t);
  }, [form, step]);

  useEffect(() => {
    if (restored.current) {
      restored.current = false;
      snackbar?.default({ title: 'Черновик восстановлен', description: 'Пароли тестовых клиентов нужно ввести заново' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (patch: Partial<WizardForm>) => setForm((prev) => ({ ...prev, ...patch }));

  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const goTo = (target: number | StepId) => {
    const idx = typeof target === 'number' ? target : STEPS.findIndex((s) => s.id === target);
    setStep(idx);
    setSubmitError(null);
    scrollTop();
  };

  const next = () => {
    setAttempted((prev) => new Set(prev).add(stepId));
    const errs = validateStep(stepId, form);
    if (Object.keys(errs).length) {
      scrollTop();
      return;
    }
    goTo(step + 1);
  };

  const submit = async () => {
    // Проверяем все шаги: если где-то ошибка — ведём на этот шаг.
    const all = new Set<StepId>(STEPS.map((s) => s.id));
    setAttempted(all);
    const bad = STEPS.findIndex((s) => Object.keys(validateStep(s.id, form)).length > 0);
    if (bad !== -1) {
      goTo(bad);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const sub = await api.createSubmission(toCreateInput(form));
      removeKey(DRAFT_KEY);
      snackbar?.default({ title: 'Заявка отправлена', description: `${sub.appName} ${form.version} · автопроверка началась` });
      navigate(`/partner/submissions/${sub.id}`);
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Неизвестная ошибка');
      setSubmitting(false);
    }
  };

  const fillDemo = () => {
    setForm((prev) => ({
      ...DEMO_FORM,
      // Подтверждение владения сохраняем, если домен тот же — его всё равно нужно пройти руками.
      ownership: prev.ownership?.domain === 'coffee-go.demo.bcc.kz' ? prev.ownership : null,
      agree: prev.agree,
    }));
    setAttempted(new Set());
    snackbar?.default({ title: 'Форма заполнена демо-данными', description: 'Coffee Go 1.0.4. Владение доменом подтвердите на шаге «Источник».' });
  };

  const clearForm = () => {
    setForm(EMPTY_FORM);
    setAttempted(new Set());
    setSavedAt(null);
    removeKey(DRAFT_KEY);
    goTo(0);
  };

  const stepperItems: StepperDesktopItem[] = STEPS.map((s, i) => {
    let status: StepperDesktopItem['status'];
    if (i === step) status = 'active';
    else if (i < step) status = attempted.has(s.id) && Object.keys(validateStep(s.id, form)).length ? 'error' : 'completed';
    else status = 'static';
    return { title: s.title, description: s.description, status };
  });

  const last = step === STEPS.length - 1;

  return (
    <div className="pp-page" ref={topRef} data-pw="partner-wizard">
      <PageHeader
        title="Новая заявка"
        subtitle="Пять шагов — и мини-приложение уйдёт на автопроверку безопасности и работоспособности."
        breadcrumbs={[{ title: 'Мои заявки', link: '/partner' }, { title: 'Новая заявка' }]}
        actions={
          <>
            {hasMeaningfulInput(form) && <Button view="neutral" size="m" onClick={clearForm} data-pw="wizard-clear">Очистить</Button>}
            <Button view="accentSecondary" size="m" onClick={fillDemo} data-pw="wizard-fill-demo">Заполнить демо-данными</Button>
          </>
        }
      />

      <div className="pf-panel pp-stepper">
        <StepperDesktop steps={stepperItems} currentStep={step + 1} orientation="horizontal" descriptionShow substepsShow={false} />
      </div>

      <div className="pp-wizard">
        <div className="pf-panel pp-wizard__main">
          <p className="pp-wizard__counter">Шаг {step + 1} из {STEPS.length}</p>
          {hasErrors && (
            <Alert autoCloseDelay={null} variant="error" title="Проверьте выделенные поля" fullWidth disableTruncate data-pw="wizard-errors">
              {Object.values(errors).filter(Boolean).slice(0, 3).join('. ')}.
            </Alert>
          )}

          {stepId === 'app' && <StepApp form={form} set={set} errors={errors} />}
          {stepId === 'source' && <StepSource form={form} set={set} errors={errors} />}
          {stepId === 'env' && <StepEnv form={form} set={set} errors={errors} />}
          {stepId === 'scenarios' && <StepScenarios form={form} set={set} errors={errors} />}
          {stepId === 'review' && <StepReview form={form} set={set} errors={errors} goTo={goTo} />}

          {submitError && (
            <Alert autoCloseDelay={null} variant="error" title="Не удалось отправить заявку" fullWidth disableTruncate data-pw="wizard-submit-error">
              Данные формы сохранены — попробуйте ещё раз. ({submitError})
            </Alert>
          )}

          <div className="pp-wizard__nav">
            <div>
              {step > 0 && <Button view="neutralFilledSecondary" size="l" onClick={() => goTo(step - 1)} data-pw="wizard-back">Назад</Button>}
            </div>
            <div className="pf-row" style={{ gap: 16 }}>
              {savedAt && <span className="pp-saved">Черновик сохранён в {formatTime(savedAt).slice(0, 5)}</span>}
              {last ? (
                <Button view="accentPrimary" size="l" loading={submitting} onClick={submit} data-pw="wizard-submit">
                  Отправить на проверку
                </Button>
              ) : (
                <Button view="accentPrimary" size="l" onClick={next} data-pw="wizard-next">
                  Далее
                </Button>
              )}
            </div>
          </div>
        </div>

        <aside className="pp-wizard__aside" aria-label="Подсказки">
          {TIPS[stepId].map((tip) => (
            <div key={tip.title} className="pf-panel pp-tip">
              <p className="pp-tip__title"><span className="pp-tip__icon">{tip.icon}</span>{tip.title}</p>
              <p className="pp-tip__text">{tip.text}</p>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
