'use client';

import { useEffect, useRef } from 'react';

/** MathLive WYSIWYG equation editor. Emits LaTeX. Created imperatively so it never runs on the server. */
export function MathField({ value, onChange }: { value: string; onChange: (latex: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<(HTMLElement & { value: string }) | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let cancelled = false;
    import('mathlive').then(() => {
      if (cancelled || !host.current || field.current) return;
      const mf = document.createElement('math-field') as HTMLElement & { value: string };
      mf.value = value;
      mf.className = 'block w-full rounded border border-zinc-300 p-2 text-lg dark:border-zinc-700';
      mf.addEventListener('input', () => onChangeRef.current(mf.value));
      host.current.appendChild(mf);
      field.current = mf;
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (field.current && field.current.value !== value) field.current.value = value;
  }, [value]);

  return <div ref={host} />;
}
