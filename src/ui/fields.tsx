import { useId, useState, type ReactNode } from 'react';

/** Form controls. `row` places the label beside the control, for the dense property panel. */
interface Common {
  label: string;
  hint?: string;
  error?: string | null;
  row?: boolean;
}

function Field({ label, hint, error, row, children }: Common & { children: (id: string, describedBy: string | undefined) => ReactNode }) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={`field${row ? ' is-row' : ''}${error ? ' has-error' : ''}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children(id, note ? `${id}-note` : undefined)}
      {note && (
        <p className="field-note" id={`${id}-note`} role={error ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

export function TextField({ value, onChange, placeholder, inputMode, ...common }: Common & { value: string; onChange: (value: string) => void; placeholder?: string; inputMode?: 'email' | 'url' | 'numeric' }) {
  return (
    <Field {...common}>
      {(id, describedBy) => <input id={id} className="input" type="text" autoComplete="off" spellCheck={false} maxLength={1000} inputMode={inputMode} value={value} placeholder={placeholder} aria-invalid={common.error ? true : undefined} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

export function TextAreaField({ value, onChange, rows, lang, maxLength, ...common }: Common & { value: string; onChange: (value: string) => void; rows: number; lang?: string; maxLength: number }) {
  return (
    <Field {...common}>
      {(id, describedBy) => <textarea id={id} className="input" rows={rows} lang={lang} spellCheck={false} maxLength={maxLength} value={value} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

/** Keeps what is being typed until it is a usable number, and settles on the nearest allowed value when the field is left. */
export function NumberField({ value, onChange, min, max, step, unit, ...common }: Common & { value: number; onChange: (value: number) => void; min: number; max: number; step: number; unit?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const usable = (text: string) => text.trim() !== '' && Number(text) >= min && Number(text) <= max;
  // A usable draft has been applied; if the value is now another one, undo or a new master changed it.
  const shown = draft !== null && !(usable(draft) && Number(draft) !== value) ? draft : value;
  return (
    <Field {...common}>
      {(id, describedBy) => (
        <span className="input-unit">
          <input
            id={id}
            className="input num"
            type="number"
            min={min}
            max={max}
            step={step}
            value={shown}
            aria-describedby={describedBy}
            onChange={(e) => {
              setDraft(e.target.value);
              if (usable(e.target.value)) onChange(e.target.valueAsNumber);
            }}
            onBlur={(e) => {
              const next = e.target.valueAsNumber;
              const settled = Number.isFinite(next) ? Math.min(max, Math.max(min, next)) : value;
              if (settled !== value) onChange(settled);
              setDraft(null);
            }}
          />
          {unit && <span className="unit">{unit}</span>}
        </span>
      )}
    </Field>
  );
}

export function SelectField<T extends string | number>({ value, onChange, options, ...common }: Common & { value: T; onChange: (value: T) => void; options: readonly { value: T; label: string }[] }) {
  return (
    <Field {...common}>
      {(id, describedBy) => (
        <select id={id} className="input" value={value} aria-describedby={describedBy} onChange={(e) => onChange(options[e.target.selectedIndex]!.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** The browser's colour picker, with the hex code beside it for pasting an exact brand colour. */
export function ColorField({ value, onChange, ...common }: Common & { value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const parse = (text: string) => {
    const hex = /^\s*#?([0-9a-f]{6})\s*$/i.exec(text)?.[1];
    return hex ? `#${hex.toLowerCase()}` : null;
  };
  const applied = draft === null ? null : parse(draft);
  const shown = draft !== null && (applied === null || applied === value) ? draft : value.toUpperCase();
  return (
    <Field {...common}>
      {(id) => (
        <span className="color-field">
          <input id={id} type="color" className="swatch" value={value} onChange={(e) => onChange(e.target.value)} />
          <input
            className="input num"
            aria-label={`${common.label} HEX`}
            spellCheck={false}
            value={shown}
            onChange={(e) => {
              setDraft(e.target.value);
              const next = parse(e.target.value);
              if (next) onChange(next);
            }}
            onBlur={() => setDraft(null)}
          />
        </span>
      )}
    </Field>
  );
}

/** `id` lets a click on the page lead to the settings behind what was clicked. */
export function Group({ id, title, open = true, children }: { id?: string; title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="group" data-group={id} open={open}>
      <summary>{title}</summary>
      <div className="group-body">{children}</div>
    </details>
  );
}
