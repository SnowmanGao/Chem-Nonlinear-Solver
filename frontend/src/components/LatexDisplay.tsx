import React, { useEffect, useState } from 'react';
import { loadMathLive } from '../lib/mathliveLoader.ts';

interface LatexDisplayProps {
  latex: string;
  className?: string;
}

type ConvertFn = (latex: string) => string;

let cachedConverter: ConvertFn | null = null;
const markupCache = new Map<string, string>();

function renderSync(cleaned: string): string | null {
  if (!cleaned) return null;
  const hit = markupCache.get(cleaned);
  if (hit !== undefined) return hit;
  if (cachedConverter) {
    try {
      const html = cachedConverter(cleaned);
      markupCache.set(cleaned, html);
      return html;
    } catch {
      return null;
    }
  }
  return null;
}

export const LatexDisplay: React.FC<LatexDisplayProps> = ({ latex, className = '' }) => {
  const cleaned = latex.trim();
  const [markup, setMarkup] = useState<string | null>(() => renderSync(cleaned));

  useEffect(() => {
    let active = true;
    if (!cleaned) {
      setMarkup(null);
      return;
    }

    const syncHit = renderSync(cleaned);
    if (syncHit !== null) {
      setMarkup(syncHit);
      return;
    }

    (async () => {
      try {
        await loadMathLive();
        const mod = await import('mathlive');
        if (typeof mod.convertLatexToMarkup === 'function') {
          cachedConverter = mod.convertLatexToMarkup;
          const html = mod.convertLatexToMarkup(cleaned);
          markupCache.set(cleaned, html);
          if (active) setMarkup(html);
        }
      } catch {
        if (active) setMarkup(null);
      }
    })();

    return () => {
      active = false;
    };
  }, [cleaned]);

  if (markup) {
    return (
      <span
        className={`ML__latex inline-block align-middle ${className}`}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    );
  }

  return (
    <code className={`font-mono-tabular ${className}`}>
      {latex}
    </code>
  );
};
