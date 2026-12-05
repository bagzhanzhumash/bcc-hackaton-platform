import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Clock, CloudCheck, Eraser, KeyRound, Lightbulb, Lock, Send, ShieldCheck, Wand2, X } from 'lucide-react';
import { api, errorMessage } from '../../api/client';
import { Button, Callout, PageHeader, Progress, cn, formatTime, toast } from '../../components';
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

interface StoredDraft { form: WizardForm; step: number; furthest?: number; savedAt: string }

/** Заголовок и пояснение каждого шага — что и зачем мы спрашиваем. */
const INTRO: Record<StepId, { title: string; text: string }> = {
  app: { title: 'О мини-приложении', text: 'Эти данные увидит проверяющий банка, а после публикации — клиенты в каталоге супераппа.' },
  source: { title: 'Откуда взять мини-приложение', text: 'Выберите, как вы публикуете сервис в супераппе. Это можно поменять до отправки.' },
  env: { title: 'Окружение проверки', text: 'На каких устройствах проверять, к чему приложению нужен доступ и под какими тестовыми клиентами входить.' },
  scenarios: { title: 'Сценарии проверки', text: 'Опишите словами, что должен сделать клиент. Агенты-персоны пройдут эти сценарии на каждом профиле — так, как сделал бы живой человек.' },
  review: { title: 'Проверьте и отправьте', text: 'После отправки сразу начнётся автопроверка. Её ход можно смотреть вживую на странице заявки.' },
};

const TIPS: Record<StepId, { icon: ReactNode; title: string; text: string }[]> = {
  app: [
    { icon: <Lightbulb size={16} />, title: 'Пишите для клиента', text: 'Описание попадёт в каталог супераппа. Коротко: что умеет сервис и чем полезен.' },
    { icon: <Clock size={16} />, title: 'Версия — это прогон', text: 'Каждая подача — новая версия. Номер должен расти: 1.0.3 → 1.0.4.' },
  ],
  source: [
    { icon: <Lock size={16} />, title: 'Только тестовый стенд', text: 'Агенты будут оформлять заказы и вызывать оплату. Не указывайте боевой адрес.' },
    { icon: <ShieldCheck size={16} />, title: 'Зачем подтверждать домен', text: 'Чтобы никто не мог натравить проверку на чужой сайт. Один раз на домен.' },
  ],
  env: [
    { icon: <ShieldCheck size={16} />, title: 'Изоляция клиентов', text: 'Клиент A создаёт заказ, клиент B пытается его открыть. Утечка между клиентами — критичная находка.' },
    { icon: <KeyRound size={16} />, title: 'Пароли не храним', text: 'Они нужны только на время прогона и стираются сразу после него.' },
  ],
  scenarios: [
    { icon: <Lightbulb size={16} />, title: 'Чем конкретнее, тем лучше', text: 'Указывайте и результат: «отменить заказ — деньги вернулись». Так агенты поймут, что считать успехом.' },
    { icon: <Clock size={16} />, title: 'Сколько ждать', text: 'Обычно автопроверка занимает 15–20 минут. В демо она ускорена.' },
  ],
  review: [
    { icon: <Clock size={16} />, title: 'Что будет дальше', text: 'Автопроверка → ревью сотрудником банка → решение. Статус виден в «Моих заявках».' },
    { icon: <ShieldCheck size={16} />, title: 'Решение принимает человек', text: 'Платформа только находит проблемы. Окончательное решение — за проверяющим банка.' },
  ],
};

type RailState = 'done' | 'current' | 'error' | 'todo';

function StepRail({
  step, furthest, form, attempted, onGo,
}: { step: number; furthest: number; form: WizardForm; attempted: Set<StepId>; onGo: (i: number) => void }) {
  const states: RailState[] = STEPS.map((s, i) => {
    if (i === step) return 'current';
    if (i > furthest) return 'todo';
    if (Object.keys(validateStep(s.id, form)).length === 0) return 'done';
    return attempted.has(s.id) ? 'error' : 'todo';
  });
  const doneCount = STEPS.filter((s, i) => i <= furthest && Object.keys(validateStep(s.id, form)).length === 0).length;
  return (
    <nav aria-label="Шаги заявки" className="panel p-4">
      <div className="px-1 lg:mb-4">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <span className="font-semibold text-ink">Готовность заявки</span>
          <span className="tabular text-ink-3">{doneCount} из {STEPS.length}</span>
        </div>
        <Progress value={(doneCount / STEPS.length) * 100} tone={doneCount === STEPS.length ? 'ok' : 'cobalt'} label="Готовность заявки" />
      </div>
      <ol className="relative hidden lg:block">
        {STEPS.map((s, i) => {
          const st = states[i];
          const reachable = i <= furthest;
          return (
            <li key={s.id} className="relative">
              {i < STEPS.length - 1 && (
                <span aria-hidden className={cn('absolute left-[23px] top-10 h-[calc(100%-28px)] w-px', i < furthest ? 'bg-cobalt/40' : 'bg-line')} />
              )}
              <button
                type="button"
                disabled={!reachable}
                onClick={() => onGo(i)}
                aria-current={st === 'current' ? 'step' : undefined}
                data-pw={`wizard-rail-${s.id}`}
                className={cn(
                  'relative flex w-full items-start gap-3 rounded-md px-2 py-2.5 text-left transition-colors',
                  st === 'current' ? 'bg-cobalt-soft/70' : reachable ? 'hover:bg-sunken' : 'cursor-default',
                )}
              >
                <span
                  className={cn(
                    'tabular grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors',
                    st === 'current' && 'bg-cobalt text-white shadow-[0_0_0_4px_rgb(var(--c-cobalt)/0.15)]',
                    st === 'done' && 'bg-ok text-white',
                    st === 'error' && 'bg-critical text-white',
                    st === 'todo' && (reachable ? 'bg-surface text-ink-2 ring-1 ring-line-strong' : 'bg-sunken text-ink-3 ring-1 ring-line'),
                  )}
                >
                  {st === 'done' ? <Check size={16} strokeWidth={3} /> : st === 'error' ? <X size={16} strokeWidth={3} /> : i + 1}
                </span>
                <span className="min-w-0 pt-0.5">
                  <span className={cn('block text-base font-semibold', st === 'todo' && !reachable ? 'text-ink-3' : 'text-ink', st === 'error' && 'text-critical-ink')}>{s.title}</span>
                  <span className="block text-sm text-ink-3">{st === 'error' ? 'Есть незаполненные поля' : s.description}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default function WizardPage() {
  const navigate = useNavigate();
  const stored = useMemo(() => readJson<StoredDraft>(DRAFT_KEY), []);
  const [form, setForm] = useState<WizardForm>(() => ({ ...EMPTY_FORM, ...(stored?.form ?? {}) }));
  const [step, setStep] = useState<number>(() => Math.min(Math.max(stored?.step ?? 0, 0), STEPS.length - 1));
  const [furthest, setFurthest] = useState<number>(() => Math.min(Math.max(stored?.furthest ?? stored?.step ?? 0, 0), STEPS.length - 1));
  const [direction, setDirection] = useState(1);
  const [attempted, setAttempted] = useState<Set<StepId>>(new Set());
  const [savedAt, setSavedAt] = useState<string | null>(stored?.savedAt ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const restored = useRef(Boolean(stored));
  const headingRef = useRef<HTMLHeadingElement>(null);

  const stepId = STEPS[step].id;
  const errors = attempted.has(stepId) ? validateStep(stepId, form) : {};
  const errorList = Object.values(errors).filter(Boolean) as string[];

  // Черновик сохраняется с задержкой и без паролей.
  useEffect(() => {
    if (!hasMeaningfulInput(form)) return;
    const t = window.setTimeout(() => {
      const at = new Date().toISOString();
      if (writeJson(DRAFT_KEY, { form: toDraft(form), step, furthest, savedAt: at } satisfies StoredDraft)) setSavedAt(at);
    }, 500);
    return () => window.clearTimeout(t);
  }, [form, step, furthest]);

  useEffect(() => {
    if (restored.current) {
      restored.current = false;
      toast('Черновик восстановлен', { description: 'Пароли тестовых клиентов нужно ввести заново' });
    }
  }, []);

  const set = (patch: Partial<WizardForm>) => setForm((prev) => ({ ...prev, ...patch }));

  const goTo = (target: number | StepId) => {
    const idx = typeof target === 'number' ? target : STEPS.findIndex((s) => s.id === target);
    setDirection(idx >= step ? 1 : -1);
    setStep(idx);
    setFurthest((f) => Math.max(f, idx));
    setSubmitError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // Фокус на заголовок шага — для клавиатуры и экранного диктора.
    window.setTimeout(() => headingRef.current?.focus({ preventScroll: true }), 220);
  };

  const next = () => {
    setAttempted((prev) => new Set(prev).add(stepId));
    if (Object.keys(validateStep(stepId, form)).length) {
      // Фокус — на первое поле с ошибкой (после перерисовки, когда у полей появится aria-invalid).
      window.setTimeout(() => {
        const bad = document.querySelector<HTMLElement>('[data-pw="partner-wizard"] [aria-invalid="true"]');
        if (bad) {
          bad.focus({ preventScroll: true });
          bad.scrollIntoView({ block: 'center', behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 0);
      return;
    }
    goTo(step + 1);
  };

  const submit = async () => {
    // Проверяем все шаги: если где-то ошибка — ведём на этот шаг.
    setAttempted(new Set<StepId>(STEPS.map((s) => s.id)));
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
      toast.success('Заявка отправлена', { description: `${sub.appName} ${form.version}: автопроверка началась` });
      navigate(`/partner/submissions/${sub.id}`);
    } catch (e) {
      setSubmitError(errorMessage(e));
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
    toast('Форма заполнена демо-данными', { description: 'Coffee Go 1.0.4. Владение доменом подтвердите на шаге «Источник».' });
  };

  const clearForm = () => {
    setForm(EMPTY_FORM);
    setAttempted(new Set());
    setSavedAt(null);
    setFurthest(0);
    removeKey(DRAFT_KEY);
    goTo(0);
  };

  const last = step === STEPS.length - 1;
  const intro = INTRO[stepId];

  return (
    <MotionConfig reducedMotion="user">
      <div data-pw="partner-wizard">
        <PageHeader
          title="Новая заявка"
          subtitle="Пять шагов — и мини-приложение уйдёт на автопроверку безопасности и работоспособности."
          breadcrumbs={[{ title: 'Мои заявки', link: '/partner' }, { title: 'Новая заявка' }]}
          actions={
            <>
              {hasMeaningfulInput(form) && (
                <Button variant="ghost" iconLeft={<Eraser size={16} />} onClick={clearForm} data-pw="wizard-clear">Очистить</Button>
              )}
              <Button variant="secondary" iconLeft={<Wand2 size={16} />} onClick={fillDemo} data-pw="wizard-fill-demo">Заполнить демо-данными</Button>
            </>
          }
        />

        <div className="grid items-start gap-6 lg:grid-cols-[288px_minmax(0,1fr)]">
          <aside className="space-y-4 lg:sticky lg:top-24" aria-label="Ход заполнения и подсказки">
            <StepRail step={step} furthest={furthest} form={form} attempted={attempted} onGo={goTo} />
            <div className="hidden space-y-3 lg:block">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={stepId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="space-y-3">
                  {TIPS[stepId].map((tip) => (
                    <div key={tip.title} className="rounded-lg border border-line bg-surface/60 p-4">
                      <p className="flex items-center gap-2 text-base font-semibold"><span className="text-cobalt">{tip.icon}</span>{tip.title}</p>
                      <p className="mt-1 text-sm text-ink-2">{tip.text}</p>
                    </div>
                  ))}
                </motion.div>
              </AnimatePresence>
            </div>
          </aside>

          <section className="panel min-w-0" aria-labelledby="wizard-step-title">
            <header className="border-b border-line px-5 pb-5 pt-5 sm:px-7">
              <p className="text-sm font-semibold text-cobalt-ink">Шаг {step + 1} из {STEPS.length}</p>
              <h2 id="wizard-step-title" ref={headingRef} tabIndex={-1} className="mt-1 text-2xl font-bold tracking-[-0.015em] focus:outline-none">{intro.title}</h2>
              <p className="mt-1.5 max-w-[68ch] text-md text-ink-2">{intro.text}</p>
            </header>

            <div className="overflow-x-clip px-5 py-6 sm:px-7">
              {errorList.length > 0 && (
                <Callout tone="danger" title="Проверьте выделенные поля" className="mb-6" data-pw="wizard-errors">
                  {errorList.slice(0, 3).join('. ')}.
                </Callout>
              )}

              <AnimatePresence mode="wait" initial={false} custom={direction}>
                <motion.div
                  key={stepId}
                  custom={direction}
                  initial={{ opacity: 0, x: direction * 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: direction * -18 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                >
                  {stepId === 'app' && <StepApp form={form} set={set} errors={errors} />}
                  {stepId === 'source' && <StepSource form={form} set={set} errors={errors} />}
                  {stepId === 'env' && <StepEnv form={form} set={set} errors={errors} />}
                  {stepId === 'scenarios' && <StepScenarios form={form} set={set} errors={errors} />}
                  {stepId === 'review' && <StepReview form={form} set={set} errors={errors} goTo={goTo} />}
                </motion.div>
              </AnimatePresence>

              {submitError && (
                <Callout tone="danger" title="Не удалось отправить заявку" className="mt-6" data-pw="wizard-submit-error">
                  Данные формы сохранены — попробуйте ещё раз. {submitError}
                </Callout>
              )}
            </div>

            <footer className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-b-lg border-t border-line bg-surface/95 px-5 py-4 backdrop-blur sm:px-7">
              {step > 0 ? (
                <Button variant="secondary" size="lg" iconLeft={<ArrowLeft size={18} />} onClick={() => goTo(step - 1)} data-pw="wizard-back">Назад</Button>
              ) : (
                <Button variant="ghost" size="lg" onClick={() => navigate('/partner')}>Отмена</Button>
              )}
              <span className="ml-auto hidden items-center gap-1.5 text-sm text-ink-3 sm:inline-flex" aria-live="polite">
                {savedAt && <><CloudCheck size={15} className="text-ok" />Черновик сохранён в {formatTime(savedAt).slice(0, 5)}</>}
              </span>
              {last ? (
                <Button variant="primary" size="lg" className="ml-auto sm:ml-0" iconLeft={<Send size={18} />} loading={submitting} onClick={submit} data-pw="wizard-submit">
                  Отправить на проверку
                </Button>
              ) : (
                <Button variant="primary" size="lg" className="ml-auto sm:ml-0" iconRight={<ArrowRight size={18} />} onClick={next} data-pw="wizard-next">
                  <span>Далее<span className="hidden sm:inline">: {STEPS[step + 1].title.toLowerCase()}</span></span>
                </Button>
              )}
            </footer>
          </section>
        </div>
      </div>
    </MotionConfig>
  );
}
