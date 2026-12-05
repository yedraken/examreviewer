'use client';

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { LATEX_SNIPPETS, expandSnippet } from '@/lib/latex-snippets';

const TRIGGER = /\\([A-Za-z][A-Za-z([|]{0,11})$/;

/**
 * Textarea with a backslash autocomplete popover.
 * Type `\fr` → pick `\frac{}{}` with Tab/Enter → Tab jumps to the next empty `{}`.
 */
export function LatexTextarea({
  value,
  onChange,
  rows = 4,
  placeholder,
  className = '',
  onSubmit,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
  onSubmit?: () => void;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [jumpMode, setJumpMode] = useState(false);

  const matches = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return LATEX_SNIPPETS.filter((s) => s.trigger.toLowerCase().startsWith(q)).slice(0, 8);
  }, [query]);

  function updateQuery(text: string, caret: number) {
    const m = TRIGGER.exec(text.slice(0, caret));
    setQuery(m ? m[1] : null);
    setActive(0);
  }

  function setCaret(pos: number) {
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });
  }

  function insert(body: string) {
    const el = ref.current!;
    const caret = el.selectionStart;
    const m = TRIGGER.exec(value.slice(0, caret));
    const start = m ? caret - m[0].length : caret;
    const { text, caret: rel } = expandSnippet(body);
    onChange(value.slice(0, start) + text + value.slice(caret));
    setQuery(null);
    setJumpMode(/\$\d/.test(body));
    setCaret(start + rel);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (matches.length) {
      if (e.key === 'ArrowDown') return e.preventDefault(), setActive((a) => (a + 1) % matches.length);
      if (e.key === 'ArrowUp') return e.preventDefault(), setActive((a) => (a - 1 + matches.length) % matches.length);
      if (e.key === 'Tab' || e.key === 'Enter') return e.preventDefault(), insert(matches[active].body);
      if (e.key === 'Escape') return e.preventDefault(), setQuery(null);
    }
    if (jumpMode && e.key === 'Tab') {
      const caret = ref.current!.selectionStart;
      const next = value.indexOf('{}', caret);
      if (next !== -1 && next - caret < 200) {
        e.preventDefault();
        setCaret(next + 1);
        return;
      }
      setJumpMode(false);
    }
    if (e.key === 'Escape') setJumpMode(false);
    if (onSubmit && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onSubmit();
    }
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        rows={rows}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        className={`w-full rounded border border-zinc-300 bg-white p-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900 ${className}`}
        onChange={(e) => {
          onChange(e.target.value);
          updateQuery(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
      />
      {matches.length > 0 && (
        <ul className="absolute left-2 z-20 mt-1 w-72 rounded border border-zinc-300 bg-white text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          {matches.map((s, i) => (
            <li
              key={s.trigger}
              onMouseDown={(e) => (e.preventDefault(), insert(s.body))}
              className={`cursor-pointer px-2 py-1 font-mono ${i === active ? 'bg-blue-100 dark:bg-blue-900' : ''}`}
            >
              {s.body.replace(/\$\d/g, '□')}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
