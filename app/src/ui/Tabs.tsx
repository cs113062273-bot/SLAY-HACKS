import type { KeyboardEvent, ReactNode } from 'react';

export function Tabs<T extends string>({ id, label, options, value, onChange, disabled }: {
  id: string;
  label: string;
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1;
    const next = { ArrowLeft: index === 0 ? last : index - 1, ArrowRight: index === last ? 0 : index + 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(options[next].value);
    event.currentTarget.parentElement?.querySelectorAll('button')[next].focus();
  }

  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {options.map((option, index) => (
        <button key={option.value} type="button" role="tab" id={`${id}-tab-${option.value}`}
          aria-controls={`${id}-panel-${option.value}`} aria-selected={value === option.value} tabIndex={value === option.value ? 0 : -1} disabled={disabled}
          onClick={() => onChange(option.value)} onKeyDown={(event) => navigate(event, index)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
