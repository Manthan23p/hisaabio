import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './ui';

/**
 * Split a list into pages. The page goes back to 1 whenever `resetKey` changes
 * (e.g. a new search or filter), and is clamped if the list gets shorter.
 */
export function usePaged<T>(items: T[], size: number, resetKey: string) {
  const [state, setState] = useState({ key: resetKey, page: 1 });
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(state.key === resetKey ? state.page : 1, pages);
  return {
    page,
    pages,
    items: items.slice((page - 1) * size, page * size),
    setPage: (p: number) => setState({ key: resetKey, page: p }),
  };
}

/** "Back · Page 2 of 5 · Next". Hidden when everything fits on one page. */
export function Pager({ page, pages, onChange, className = '' }: { page: number; pages: number; onChange: (p: number) => void; className?: string }) {
  if (pages <= 1) return null;
  return (
    <nav className={`pager ${className}`} aria-label="Pages">
      <Button size="sm" variant="ghost" icon={<ChevronLeft size={16} />} disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Back
      </Button>
      <span className="small muted" aria-live="polite">
        Page {page} of {pages}
      </span>
      <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Next <ChevronRight size={16} />
      </Button>
    </nav>
  );
}

/** Scroll smoothly back to the top of a list after changing page. */
export function scrollToList(el: Element | null) {
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - 90;
  window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}
