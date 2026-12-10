import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  ChevronRight,
  Download,
  FileJson,
  HardDrive,
  Laptop,
  Moon,
  Share2,
  Smartphone,
  Sun,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { db } from '../db/db';
import { clearAllData, exportBackup, importBackup, markBackedUp } from '../db/repo';
import { useData } from '../hooks/useData';
import { useTheme, type ThemePref } from '../hooks/useTheme';
import { useConfirm, useToast } from '../components/feedback';
import { Modal } from '../components/Modal';
import { Button, Segmented } from '../components/ui';
import { backupFileName, validateBackup, type BackupData } from '../lib/backup';
import { COPYRIGHT } from '../lib/about';
import { canShareFiles, saveFile, shareText } from '../lib/download';
import { isNativeApp } from '../lib/platform';
import { formatTimestamp } from '../lib/dates';

const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export default function SettingsPage() {
  const { users, expenses, settlements, lastBackupAt } = useData();
  const theme = useTheme();
  const toast = useToast();
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<{ data: BackupData; fileName: string; exportedAt: string; summary: { users: number; expenses: number; settlements: number; voided: number } } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [usage, setUsage] = useState<string | null>(null);
  const activity = useLiveQuery(() => db.activity.orderBy('ts').reverse().limit(40).toArray(), []);

  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((e) => e.usage !== undefined && setUsage(`${((e.usage ?? 0) / 1024 / 1024).toFixed(2)} MB`))
      .catch(() => {});
  }, []);

  async function getBackupJson() {
    const backup = await exportBackup();
    return JSON.stringify(backup, null, 2);
  }

  async function onExport() {
    setBusy('export');
    try {
      const ok = await saveFile(backupFileName(), await getBackupJson(), 'application/json', 'Hisaabio backup');
      if (ok) {
        await markBackedUp();
        toast.success(isNativeApp() ? 'Choose where to keep the backup file (Files or Drive).' : 'Backup file saved in your Downloads. Keep it safe.');
      }
    } catch {
      toast.error('Could not make the backup file.');
    } finally {
      setBusy(null);
    }
  }

  async function onShare() {
    setBusy('share');
    try {
      const ok = await shareText(backupFileName(), await getBackupJson(), 'application/json', 'Hisaabio backup');
      if (ok) {
        await markBackedUp();
      } else {
        toast.info('Sending is not possible here. Use “Save backup file”.');
      }
    } catch {
      toast.error('Could not send the backup file.');
    } finally {
      setBusy(null);
    }
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      toast.error('This file is too big. It is not a Hisaabio backup.');
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      toast.error('This is not a Hisaabio backup. Please pick the .json backup file.');
      return;
    }
    const v = validateBackup(raw);
    if (!v.ok) {
      await confirm({
        title: 'Cannot load this backup',
        tone: 'warn',
        confirmLabel: 'OK',
        message: (
          <div className="stack-sm">
            <span>Nothing was changed. Problems:</span>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {v.errors.map((er, i) => (
                <li key={i}>{er}</li>
              ))}
            </ul>
          </div>
        ),
      });
      return;
    }
    setPending({ data: v.data, fileName: file.name, exportedAt: v.exportedAt, summary: v.summary });
    setImportOpen(true);
  }

  async function applyImport() {
    if (!pending) return;
    setBusy('import');
    try {
      await importBackup(pending.data, pending.fileName);
      setImportOpen(false);
      toast.success(`Loaded ${pending.summary.users} people, ${pending.summary.expenses} expenses and ${pending.summary.settlements} payments.`);
    } catch (e) {
      console.error(e);
      toast.error('Could not load the backup. Your data was not changed.');
    } finally {
      setBusy(null);
    }
  }

  async function onClearAll() {
    const ok = await confirm({
      title: 'Delete all data?',
      tone: 'danger',
      confirmLabel: 'Delete everything',
      requireText: 'DELETE',
      message: `This will delete ${users.length} people, ${expenses.length} expenses and ${settlements.length} payments from this device forever. Save a backup first if you may need them.`,
    });
    if (!ok) return;
    setBusy('clear');
    try {
      await clearAllData();
      toast.success('All data deleted. A new YOU profile was made.');
    } catch {
      toast.error('Could not delete the data.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Settings &amp; Backup</h1>
          <p className="sub">Look, backup, moving data to another device, and storage.</p>
        </div>
      </div>

      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          <section className="card pad-lg">
            <div className="card-title">
              <h2>Look</h2>
            </div>
            <Segmented<ThemePref>
              label="Theme"
              block
              value={theme.pref}
              onChange={theme.set}
              options={[
                { value: 'system', label: 'Auto', icon: <Laptop size={15} /> },
                { value: 'light', label: 'Light', icon: <Sun size={15} /> },
                { value: 'dark', label: 'Dark', icon: <Moon size={15} /> },
              ]}
            />
          </section>

          <section className="card pad-lg">
            <div className="card-title">
              <div>
                <h2>Backup</h2>
                <div className="sub">{lastBackupAt ? `Last backup: ${formatTimestamp(lastBackupAt)}` : 'No backup saved yet'}</div>
              </div>
              <FileJson size={22} className="muted" />
            </div>
            <div className="stack">
              <div className="row wrap" style={{ gap: 10 }}>
                <Button variant="primary" icon={<Download size={18} />} onClick={onExport} loading={busy === 'export'}>
                  Save backup file
                </Button>
                {canShareFiles() && (
                  <Button variant="soft" icon={<Share2 size={18} />} onClick={onShare} loading={busy === 'share'}>
                    Send backup file
                  </Button>
                )}
                <Button icon={<Upload size={18} />} onClick={() => fileRef.current?.click()} loading={busy === 'import'}>
                  Load backup file
                </Button>
                <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onPickFile} aria-label="Choose backup file" />
              </div>
              <p className="small muted">
                A backup is one <b>.json</b> file with all your people, expenses and payments. Loading a backup file <b>replaces</b> the data on this device. If the file has a problem, nothing is changed.
              </p>
            </div>
          </section>

          <section className="card pad-lg">
            <div className="card-title">
              <div>
                <h2>Move data to another device</h2>
                <div className="sub">Each phone and computer keeps its own data.</div>
              </div>
              <Smartphone size={22} className="muted" />
            </div>
            <ol className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, color: 'var(--text-2)' }}>
              <li>
                On the device that has your data, tap <b>Save backup file</b>.
              </li>
              <li>Send the file to the other device: Google Drive, email, WhatsApp to yourself, or USB cable.</li>
              <li>
                On the other device, open Hisaabio → Settings → <b>Load backup file</b> and pick the file.
              </li>
              <li>Check the numbers and tap <b>Yes, load it</b>. Now both devices have the same data.</li>
            </ol>
            <p className="tiny muted mt-2">Data does not copy by itself. Save a new backup file after you make changes.</p>
          </section>

        </div>

        <div className="stack">
          <section className="card pad-lg">
            <div className="card-title">
              <div>
                <h2>Storage used</h2>
                <div className="sub">Space your data takes on this device</div>
              </div>
              <HardDrive size={22} className="muted" />
            </div>
            <div className="storage-num">{usage ?? '—'}</div>
          </section>

          <section className="card flush">
            <details className="disclosure" style={{ padding: '16px 18px' }}>
              <summary>
                <Activity size={17} /> History of changes
                <span className="muted small">({activity?.length ?? 0} recent)</span>
                <ChevronRight size={16} className="chev" />
              </summary>
              <div className="list" style={{ margin: '10px -18px -16px' }}>
                {(activity ?? []).map((a) => (
                  <div key={a.id} className="list-item" style={{ padding: '10px 18px' }}>
                    <div className="grow">
                      <div className="small" style={{ overflowWrap: 'anywhere' }}>
                        {a.summary}
                      </div>
                      <div className="tiny muted">{formatTimestamp(a.ts)}</div>
                    </div>
                  </div>
                ))}
                {activity?.length === 0 && <div className="list-item muted small">No changes yet.</div>}
              </div>
            </details>
          </section>

          <section className="card pad-lg" style={{ borderColor: 'color-mix(in srgb, var(--neg-mark) 35%, var(--border))' }}>
            <div className="card-title">
              <div>
                <h2 style={{ color: 'var(--neg)' }}>Delete all data</h2>
                <div className="sub">Remove everything from this device forever.</div>
              </div>
              <TriangleAlert size={22} style={{ color: 'var(--neg)' }} />
            </div>
            <Button variant="danger" icon={<Trash2 size={17} />} onClick={onClearAll} loading={busy === 'clear'}>
              Delete all data
            </Button>
          </section>

          <p className="tiny muted" style={{ textAlign: 'center' }}>
            Hisaabio v{__APP_VERSION__} · works without internet
            <br />
            {COPYRIGHT}
          </p>
        </div>
      </div>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        locked={busy === 'import'}
        title="Load this backup?"
        icon={
          <div className="dialog-icon warn">
            <Upload size={22} />
          </div>
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setImportOpen(false)} disabled={busy === 'import'}>
              Cancel
            </Button>
            <Button variant="danger" onClick={applyImport} loading={busy === 'import'}>
              Yes, load it
            </Button>
          </>
        }
      >
        {pending && (
          <div className="stack">
            <div className="callout" style={{ padding: '10px 14px' }}>
              <FileJson size={18} />
              <div className="small">
                <b style={{ overflowWrap: 'anywhere' }}>{pending.fileName}</b>
                <div className="muted">{pending.exportedAt ? `Saved on ${formatTimestamp(Date.parse(pending.exportedAt))}` : 'Date unknown'} · file is OK</div>
              </div>
            </div>
            <dl className="kv">
              <dt>People</dt>
              <dd>
                {pending.summary.users} <span className="muted">(now on this device: {users.length})</span>
              </dd>
              <dt>Expenses</dt>
              <dd>
                {pending.summary.expenses} <span className="muted">(now on this device: {expenses.length})</span>
              </dd>
              <dt>Payments</dt>
              <dd>
                {pending.summary.settlements}
                {pending.summary.voided ? ` + ${pending.summary.voided} cancelled` : ''} <span className="muted">(now on this device: {settlements.length})</span>
              </dd>
            </dl>
            {(expenses.length > 0 || settlements.length > 0 || users.length > 1) && (
              <div className="callout warn" style={{ padding: '10px 14px' }}>
                <TriangleAlert size={18} />
                <div className="small">
                  The data on this device now will be <b>replaced</b>. Save a backup of it first if you may need it.
                  <div className="actions">
                    <Button size="sm" icon={<Download size={15} />} onClick={onExport} loading={busy === 'export'}>
                      Save current data first
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
