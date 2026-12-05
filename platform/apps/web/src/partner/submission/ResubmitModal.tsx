import { useEffect, useState } from 'react';
import { Alert, Input, ModalV2, Textarea } from 'bcc-design';
import type { Submission } from '@preflight/shared';
import { api } from '../../api/client';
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
  open,
  onClose,
  submissionId,
  currentVersion,
  fixedTitles,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  submissionId: string;
  currentVersion: string;
  /** Заголовки находок, отмеченных в чек-листе как исправленные, — для черновика описания. */
  fixedTitles: string[];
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
      setError(e instanceof Error ? e.message : 'Неизвестная ошибка');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalV2
      open={open}
      onClose={busy ? undefined : onClose}
      closable={!busy}
      type="custom"
      title="Подать исправленную версию"
      description="Новая версия сразу уйдёт на автопроверку. Тестовые клиенты, профили и сценарии останутся прежними."
      width={600}
      actions={[
        { view: 'neutralFilledSecondary', title: 'Отмена', onClick: onClose, disabled: busy },
        { view: 'accentPrimary', title: 'Отправить на проверку', onClick: submit, loading: busy, 'data-pw': 'resubmit-confirm' },
      ]}
      data-pw="resubmit-modal"
    >
      <div className="pf-stack" style={{ paddingTop: 8 }}>
        <Input
          label="Новая версия"
          name="version"
          value={version}
          onChange={(_, { value }) => setVersion(value)}
          error={tried ? versionError : undefined}
          hint={tried && versionError ? undefined : `Текущая версия — ${currentVersion}`}
          preserveCaptionSpace
          fullWidth
          data-pw="resubmit-version"
        />
        <Textarea
          label="Что исправлено"
          labelType="outer"
          name="changelog"
          value={changelog}
          onChange={(_, { value }) => setChangelog(value)}
          error={tried ? changelogError : undefined}
          hint="Проверяющий увидит этот текст рядом с результатами нового прогона."
          rows={6}
          maxLength={1000}
          fullWidth
          data-pw="resubmit-changelog"
        />
        {error && (
          <Alert autoCloseDelay={null} variant="error" title="Не удалось отправить" fullWidth disableTruncate>
            Попробуйте ещё раз. ({error})
          </Alert>
        )}
      </div>
    </ModalV2>
  );
}
