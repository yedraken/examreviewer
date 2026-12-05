'use client';

import { useEffect, useRef } from 'react';
import renderMathInElement from 'katex/contrib/auto-render';

/** Plain text (never HTML) with \( \) and \[ \] math rendered by KaTeX. */
export function MathText({ text, className = '', as = 'div' }: { text: string; className?: string; as?: 'div' | 'span' }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.textContent = text;
    renderMathInElement(el, {
      delimiters: [
        { left: '\\[', right: '\\]', display: true },
        { left: '\\(', right: '\\)', display: false },
      ],
      throwOnError: false,
      strict: false,
    });
  }, [text]);
  const Tag = as as any;
  return <Tag ref={ref} className={`whitespace-pre-wrap ${className}`} />;
}
