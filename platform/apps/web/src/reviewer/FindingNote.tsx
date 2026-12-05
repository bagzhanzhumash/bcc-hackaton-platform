import { useState } from 'react';
import { Button, Textarea } from 'bcc-design';
import { IconLock } from '../components';

/** Заметка проверяющего к находке (локально, в состоянии страницы). Подставляется во внутреннюю заметку решения. */
export function FindingNote({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');

  if (editing) {
    return (
      <div className="rv-note rv-note--edit">
        <Textarea
          label="Заметка проверяющего"
          labelType="outer"
          value={draft}
          onChange={(_, { value: v }) => setDraft(v)}
          rows={2}
          fullWidth
          hint="Только для банка. Попадёт во внутреннюю заметку решения."
          autoFocus
        />
        <div className="pf-row">
          <Button view="accentPrimary" size="s" onClick={() => { onChange(draft.trim()); setEditing(false); }}>Сохранить</Button>
          <Button view="neutralFilledSecondary" size="s" onClick={() => { setDraft(value ?? ''); setEditing(false); }}>Отмена</Button>
        </div>
      </div>
    );
  }

  if (value) {
    return (
      <div className="rv-note">
        <span className="rv-note__icon"><IconLock size={16} /></span>
        <div className="rv-note__text"><b>Моя заметка:</b> {value}</div>
        <Button view="link" size="s" onClick={() => { setDraft(value); setEditing(true); }}>Изменить</Button>
      </div>
    );
  }

  return (
    <button type="button" className="rv-note-add" onClick={() => { setDraft(''); setEditing(true); }}>
      <IconLock size={16} /> Добавить заметку проверяющего
    </button>
  );
}
