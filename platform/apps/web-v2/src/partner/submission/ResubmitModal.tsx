import { useEffect, useState } from 'react';
import { Send, Upload } from 'lucide-react';
import type { Submission } from '@preflight/shared';
import { api, errorMessage } from '../../api/client';
import { Button, Callout, Field, Input, Modal, Textarea } from '../../components';
import { VERSION_RE } from '../wizard/form';

function bumpPatch(v: string): string {
  const m = v.match(/^(\d+)\.(\d+)\.(\d+)$/);
  return m ? `${m[1]}.${m[2]}.${Number(m[3]) + 1}` : '';
}

function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export function ResubmitModal({
  open, onClose, submissionId, currentVersion, fixedTitles, totalMustFix, onDone,
}: {
  open: boolean;
  onClose: () => void;
  submissionId: string;
  currentVersion: string;
  /** Заголовки находок, отмеченных в чек-листе как исправленные, — для черновика описания. */
  fixedTitles: string[];
  totalMustFix: number;
  onDone: (s: Submission) => void;
}) {
  const [version, setVersion] = useState('');
  const [changelog, setChangelog] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setVersion(bumpPatch(currentVersion));
    setChangelog(fixedTitles.length ? `Исправлено:\n${fixedTitles.map((t) => `— ${t}`).join('\n')}` : '');
    setTried(false);
    setError(null);
    // Заполняем только при открытии.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const versionError = !version.trim()
    ? 'Укажите новую версию'
    : !VERSION_RE.test(version.trim())
      ? 'Формат версии: 1.0.4'
      : compareVersions(version.trim(), currentVersion) <= 0
        ? `Версия должна быть больше текущей (${currentVersion})`
        : undefined;
  const changelogError = changelog.trim().length < 10 ? 'Опишите, что исправлено: минимум 10 символов' : undefined;

  const submit = async () => {
    setTried(true);
    if (versionError || changelogError) return;
    setBusy(true);
    setError(null);
    try {
      const s = await api.resubmit(submissionId, { version: version.trim(), changelog: changelog.trim() });
      onDone(s);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      dismissible={!busy}
      size="md"
      icon={<span className="grid h-10 w-10 place-items-center rounded-md bg-cobalt-soft text-cobalt"><Upload size={20} /></span>}
      title="Подать исправленную версию"
      description="Новая версия сразу уйдёт на автопроверку. Тестовые клиенты, профили и сценарии останутся прежними."
      data-pw="resubmit-modal"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Отмена</Button>
          <Button variant="primary" iconLeft={<Send size={16} />} onClick={submit} loading={busy} data-pw="resubmit-confirm">Отправить на проверку</Button>
        </>
      }
    >
      <div className="space-y-5">
        {totalMustFix > 0 && (
          <Callout tone={fixedTitles.length === totalMustFix ? 'ok' : 'warning'} title={`Отмечено исправленным: ${fixedTitles.length} из ${totalMustFix}`}>
            {fixedTitles.length === totalMustFix
              ? 'Все обязательные замечания отмечены. Описание ниже собрано из чек-листа — дополните его при необходимости.'
              : 'Неисправленные обязательные замечания снова попадут в отчёт, и банк не сможет одобрить публикацию.'}
          </Callout>
        )}
        <Field label="Новая версия" required error={tried ? versionError : undefined} hint={`Текущая версия — ${currentVersion}`}>
          {(p) => (
            <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="version" className="font-mono"
              value={version} onChange={(e) => setVersion(e.target.value)} data-pw="resubmit-version" />
          )}
        </Field>
        <Field label="Что исправлено" required error={tried ? changelogError : undefined} hint="Проверяющий увидит этот текст рядом с результатами нового прогона.">
          {(p) => (
            <Textarea id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="changelog" rows={6} maxLength={1000}
              value={changelog} onChange={(e) => setChangelog(e.target.value)} data-pw="resubmit-changelog" />
          )}
        </Field>
        {error && <Callout tone="danger" title="Не удалось отправить">Попробуйте ещё раз. {error}</Callout>}
      </div>
    </Modal>
  );
}
