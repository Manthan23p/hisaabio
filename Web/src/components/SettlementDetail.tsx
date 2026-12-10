import { useState } from 'react';
import { ArrowRight, Ban, Pencil, RotateCcw } from 'lucide-react';
import { useData } from '../hooks/useData';
import { useConfirm, useToast } from './feedback';
import { Modal } from './Modal';
import { Avatar, Button, Money } from './ui';
import { formatDate, formatTime, formatTimestamp } from '../lib/dates';
import { formatINR } from '../lib/money';
import { setSettlementVoid } from '../db/repo';
import type { Settlement } from '../lib/types';

/** Details of one payback, with Edit and Cancel payment / Undo cancel. */
export function SettlementDetail({ id, open, onClose, onEdit }: { id: string | null; open: boolean; onClose: () => void; onEdit: (s: Settlement) => void }) {
  const { settlements, userMap } = useData();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const s = settlements.find((x) => x.id === id);
  const name = (uid: string) => userMap.get(uid)?.name ?? 'Unknown';

  async function toggleVoid() {
    if (!s) return;
    const voiding = s.status === 'recorded';
    const ok = await confirm({
      title: voiding ? 'Cancel this payment?' : 'Count this payment again?',
      message: voiding
        ? `${name(s.fromId)} → ${name(s.toId)} ${formatINR(s.amount)} will not count any more. It stays in the list as cancelled, and you can undo this later.`
        : `${name(s.fromId)} → ${name(s.toId)} ${formatINR(s.amount)} will count in the totals again.`,
      confirmLabel: voiding ? 'Yes, cancel it' : 'Yes, count it',
      cancelLabel: voiding ? 'Keep it' : 'No',
      tone: voiding ? 'danger' : 'brand',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await setSettlementVoid(s.id, voiding);
      toast.success(voiding ? 'Payment cancelled. Totals updated.' : 'Payment counted again. Totals updated.');
      onClose();
    } catch {
      toast.error('Could not update the payment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open && !!s}
      onClose={onClose}
      title="Payment details"
      subtitle={s?.status === 'void' ? 'This payment was cancelled. It does not count.' : 'This payment counts in all totals.'}
      footer={
        s && (
          <>
            <Button variant={s.status === 'void' ? 'soft' : 'danger-soft'} icon={s.status === 'void' ? <RotateCcw size={16} /> : <Ban size={16} />} onClick={toggleVoid} loading={busy}>
              {s.status === 'void' ? 'Undo cancel' : 'Cancel payment'}
            </Button>
            <Button variant="primary" icon={<Pencil size={16} />} onClick={() => onEdit(s)} disabled={busy}>
              Edit
            </Button>
          </>
        )
      }
    >
      {s && (
        <div className="stack">
          <div className="row" style={{ justifyContent: 'center', gap: 14, padding: '6px 0 10px' }}>
            <div className="stack-sm" style={{ alignItems: 'center' }}>
              <Avatar user={userMap.get(s.fromId)} size="lg" />
              <b className="small">{name(s.fromId)}</b>
            </div>
            <ArrowRight className="muted" />
            <div className="stack-sm" style={{ alignItems: 'center' }}>
              <Avatar user={userMap.get(s.toId)} size="lg" />
              <b className="small">{name(s.toId)}</b>
            </div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '2rem', fontWeight: 760, letterSpacing: '-0.03em', textDecoration: s.status === 'void' ? 'line-through' : undefined }}>
              <Money paise={s.amount} className={s.status === 'void' ? 'muted' : ''} />
            </div>
          </div>
          <dl className="kv">
            <dt>Status</dt>
            <dd>{s.status === 'void' ? <span className="badge">Cancelled</span> : <span className="badge pos">Paid</span>}</dd>
            <dt>Date</dt>
            <dd>
              {formatDate(s.date)}
              {s.time && `, ${formatTime(s.time)}`}
            </dd>
            {s.note && (
              <>
                <dt>Note</dt>
                <dd>{s.note}</dd>
              </>
            )}
            <dt>Added on</dt>
            <dd>{formatTimestamp(s.createdAt)}</dd>
            {s.updatedAt !== s.createdAt && (
              <>
                <dt>Last changed</dt>
                <dd>{formatTimestamp(s.updatedAt)}</dd>
              </>
            )}
            <dt>Payment ID</dt>
            <dd className="tiny muted">{s.id}</dd>
          </dl>
        </div>
      )}
    </Modal>
  );
}
