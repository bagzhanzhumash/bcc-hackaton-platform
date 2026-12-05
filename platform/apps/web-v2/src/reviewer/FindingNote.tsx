import { useState } from 'react';
import { Lock, NotebookPen } from 'lucide-react';
import { Button, Field, Textarea } from '../components';

/** Заметка проверяющего к находке (локально, в состоянии страницы). Подставляется во внутреннюю заметку решения. */
export function FindingNote({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');

  if (editing) {
    return (
      <div className="flex flex-col gap-2.5">
        <Field label="Заметка проверяющего" hint="Только для банка. Попадёт во внутреннюю заметку решения.">
          {(p) => (
            <Textarea id={p.id} aria-describedby={p.describedBy} rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus className="bg-surface" />
          )}
        </Field>
        <div className="flex gap-2">
          <Button variant="primary" size="sm" onClick={() => { onChange(draft.trim()); setEditing(false); }}>Сохранить</Button>
          <Button variant="ghost" size="sm" onClick={() => { setDraft(value ?? ''); setEditing(false); }}>Отмена</Button>
        </div>
      </div>
    );
  }

  if (value) {
    return (
      <div className="flex items-start gap-2.5">
        <Lock size={15} className="mt-[3px] shrink-0 text-high-ink" />
        <p className="min-w-0 flex-1 text-base text-ink"><b className="font-semibold">Моя заметка:</b> {value}</p>
        <Button variant="link" size="sm" onClick={() => { setDraft(value); setEditing(true); }}>Изменить</Button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => { setDraft(''); setEditing(true); }}
      className="inline-flex items-center gap-2 rounded text-base font-semibold text-ink-2 hover:text-cobalt"
    >
      <NotebookPen size={16} /> Добавить заметку проверяющего
    </button>
  );
}
