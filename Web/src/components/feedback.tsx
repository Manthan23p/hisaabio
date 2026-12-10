import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, Info, Trash2, X } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './ui';

/* ------------------------------------------------------------------ toasts */

type ToastKind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: ToastKind;
  message: ReactNode;
  leaving?: boolean;
  action?: { label: string; onClick: () => void };
}
interface ToastApi {
  success: (m: ReactNode, action?: Toast['action']) => void;
  error: (m: ReactNode) => void;
  info: (m: ReactNode, action?: Toast['action']) => void;
}

const ToastCtx = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const c = useContext(ToastCtx);
  if (!c) throw new Error('useToast outside provider');
  return c;
}

/* ---------------------------------------------------------------- confirm */

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'brand' | 'warn';
  /** Require the user to type this exact text before confirming. */
  requireText?: string;
}
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>;
const ConfirmCtx = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const c = useContext(ConfirmCtx);
  if (!c) throw new Error('useConfirm outside provider');
  return c;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 250);
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: ReactNode, action?: Toast['action']) => {
      const id = ++seq.current;
      setToasts((t) => [...t.slice(-2), { id, kind, message, action }]);
      window.setTimeout(() => dismiss(id), kind === 'error' ? 6000 : action ? 6000 : 3600);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (m, a) => push('success', m, a),
      error: (m) => push('error', m),
      info: (m, a) => push('info', m, a),
    }),
    [push],
  );

  // Confirm dialog state
  const [req, setReq] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const confirm = useCallback<ConfirmFn>(
    (o) =>
      new Promise<boolean>((resolve) => {
        setTyped('');
        setReq({ ...o, resolve });
        setOpen(true);
      }),
    [],
  );
  const finish = (v: boolean) => {
    req?.resolve(v);
    setOpen(false);
  };
  const tone = req?.tone ?? 'brand';
  const typedOk = !req?.requireText || typed.trim() === req.requireText;

  return (
    <ToastCtx.Provider value={api}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        <Modal
          open={open}
          onClose={() => finish(false)}
          title={req?.title ?? ''}
          icon={
            <div className={`dialog-icon ${tone === 'danger' ? 'danger' : tone === 'warn' ? 'warn' : 'brand'}`}>
              {tone === 'danger' ? <Trash2 size={22} /> : tone === 'warn' ? <AlertTriangle size={22} /> : <Info size={22} />}
            </div>
          }
          footer={
            <>
              <Button variant="ghost" onClick={() => finish(false)}>
                {req?.cancelLabel ?? 'Cancel'}
              </Button>
              <Button variant={tone === 'danger' ? 'danger' : 'primary'} disabled={!typedOk} onClick={() => finish(true)} data-autofocus={!req?.requireText || undefined}>
                {req?.confirmLabel ?? 'Yes'}
              </Button>
            </>
          }
        >
          {req?.message && <div className="muted" style={{ color: 'var(--text-2)' }}>{req.message}</div>}
          {req?.requireText && (
            <div className="field mt-2">
              <label htmlFor="confirm-text">
                Type <b>{req.requireText}</b> to confirm
              </label>
              <input
                id="confirm-text"
                className="input"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                data-autofocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && typedOk) finish(true);
                }}
              />
            </div>
          )}
        </Modal>
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind} ${t.leaving ? 'leaving' : ''}`}>
              <span className="ti">{t.kind === 'success' ? <Check size={15} strokeWidth={3} /> : t.kind === 'error' ? <X size={15} strokeWidth={3} /> : <Info size={15} strokeWidth={2.5} />}</span>
              <span className="grow">{t.message}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action!.onClick();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}
