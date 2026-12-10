'use client';
import { useRef, useState, useTransition } from 'react';
import { updateEntry } from '@/lib/actions';

/** Celda de la hoja de presupuesto: se edita como en Excel y se guarda al salir del campo o con Enter. */
export function HojaCelda({ id, field, value, label, money }: { id: string; field: 'concept' | 'amount'; value: string; label: string; money?: boolean }) {
  const [saved, setSaved] = useState(value);
  const [state, setState] = useState<'' | 'saving' | 'ok'>('');
  const [, start] = useTransition();
  const ref = useRef<HTMLInputElement>(null);
  const save = () => {
    const v = ref.current?.value.trim() ?? '';
    if (v === saved || (field === 'concept' && !v)) { if (ref.current && !v) ref.current.value = saved; return; }
    const f = new FormData();
    f.set('id', id); f.set(field, v);
    setState('saving');
    start(async () => { await updateEntry(f); setSaved(v); setState('ok'); setTimeout(() => setState(''), 1400); });
  };
  return (
    <input
      ref={ref}
      className={'hoja-in' + (money ? ' num' : '') + (state ? ' ' + state : '')}
      defaultValue={value}
      aria-label={label}
      inputMode={money ? 'decimal' : undefined}
      onBlur={save}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ref.current?.blur(); } if (e.key === 'Escape' && ref.current) { ref.current.value = saved; ref.current.blur(); } }}
    />
  );
}
