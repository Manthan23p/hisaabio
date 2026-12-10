import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Block closing via backdrop/Escape (e.g. while saving). */
  locked?: boolean;
}

const EXIT_MS = 220;

/**
 * Accessible dialog: bottom sheet on phones, centred card on larger screens.
 * Animates in and out, traps Tab focus, closes on Escape/backdrop and
 * restores focus to the opener.
 */
export function Modal({ open, onClose, title, subtitle, icon, children, footer, wide, locked }: ModalProps) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (open) {
      opener.current = document.activeElement;
      setMounted(true);
      setClosing(false);
    } else if (mounted) {
      setClosing(true);
      const t = window.setTimeout(() => {
        setMounted(false);
        setClosing(false);
        (opener.current as HTMLElement | null)?.focus?.();
      }, EXIT_MS);
      return () => window.clearTimeout(t);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mounted || closing) return;
    const el = panel.current;
    const first = el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>('input, select, textarea, button:not(.modal-x)');
    window.setTimeout(() => first?.focus({ preventScroll: true }), 40);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mounted, closing]);

  const requestClose = useCallback(() => {
    if (!locked) onClose();
  }, [locked, onClose]);

  // Escape closes the top-most open dialog, wherever focus currently is.
  useEffect(() => {
    if (!mounted || closing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const roots = document.querySelectorAll('.modal-root:not(.closing)');
      if (roots[roots.length - 1] !== panel.current?.parentElement) return;
      e.preventDefault();
      requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mounted, closing, requestClose]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab' && panel.current) {
      const f = Array.from(panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'));
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  if (!mounted) return null;
  return createPortal(
    <div className={`modal-root ${closing ? 'closing' : ''}`} onKeyDown={onKeyDown}>
      <div className="modal-backdrop" onClick={requestClose} />
      <div ref={panel} className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-head">
          <div>
            {icon}
            <h2 id={titleId}>{title}</h2>
            {subtitle && <div className="sub">{subtitle}</div>}
          </div>
          <button type="button" className="icon-btn modal-x" onClick={requestClose} aria-label="Close" disabled={locked}>
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
