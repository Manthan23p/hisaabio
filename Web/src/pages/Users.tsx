import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleAlert, Search, UserPlus, Users as UsersIcon } from 'lucide-react';
import { useData } from '../hooks/useData';
import { useToast } from '../components/feedback';
import { Avatar, Button, EmptyState, Money, PageSkeleton } from '../components/ui';
import { AppError, addUser, DuplicateUserError } from '../db/repo';
import { MAX_NAME_LENGTH, nameKey } from '../lib/names';
import { formatINR } from '../lib/money';
import type { User } from '../lib/types';

export default function UsersPage() {
  const { loading, users, ledger } = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [dupe, setDupe] = useState<User | null>(null);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [fresh, setFresh] = useState<string | null>(null);

  if (loading) return <PageSkeleton variant="list" />;

  // Live duplicate hint while typing (case-insensitive).
  const liveDupe = name.trim() ? users.find((u) => u.nameKey === nameKey(name)) : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setDupe(null);
    if (saving) return;
    setSaving(true);
    try {
      const u = await addUser(name);
      setName('');
      setFresh(u.id);
      toast.success(`${u.name} added.`);
    } catch (err) {
      if (err instanceof DuplicateUserError) setDupe(err.existing);
      else setError(err instanceof AppError ? err.message : 'Could not add this person.');
    } finally {
      setSaving(false);
    }
  }

  const shown = q.trim() ? users.filter((u) => u.nameKey.includes(nameKey(q))) : users;
  const showDupe = dupe ?? liveDupe ?? null;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>People</h1>
          <p className="sub">Add the people you share costs with. You can change a name any time.</p>
        </div>
      </div>

      <form className="card pad-lg" onSubmit={submit}>
        <label htmlFor="new-user" className="field-label">
          Add a person
        </label>
        <div className="row mt-1" style={{ gap: 10 }}>
          <input
            id="new-user"
            className={`input ${error ? 'invalid' : ''}`}
            placeholder="Name, e.g. Rahul"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
              setDupe(null);
            }}
          />
          <Button type="submit" variant="primary" icon={<UserPlus size={18} />} loading={saving} disabled={!name.trim()}>
            Add
          </Button>
        </div>
        {error && <div className="form-error mt-1">{error}</div>}
        {showDupe && (
          <div className="callout warn mt-2" style={{ padding: '10px 14px' }}>
            <CircleAlert size={18} />
            <div>
              <b>{showDupe.name}</b> is already added. Each name can be used only once.
              <div className="actions">
                <Button type="button" size="sm" variant="primary" onClick={() => navigate(`/users/${showDupe.id}`)}>
                  Open {showDupe.name}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setName(''); setDupe(null); }}>
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        )}
      </form>

      <div className="section-head section">
        <h2>
          {users.length} {users.length === 1 ? 'person' : 'people'}
        </h2>
        {users.length > 6 && (
          <label className="search" style={{ flex: '0 1 240px' }}>
            <span className="sr-only">Search users</span>
            <Search size={17} />
            <input className="input" type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="card">
          <EmptyState icon={<UsersIcon size={30} />} title="No one found">
            Try another name.
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-users stagger">
          {shown.map((u) => {
            const t = ledger.totals.get(u.id);
            const net = t?.net ?? 0;
            return (
              <Link key={u.id} to={`/users/${u.id}`} className="card user-card interactive" style={fresh === u.id ? { borderColor: 'var(--brand)' } : undefined}>
                <div className="top">
                  <Avatar user={u} size="lg" />
                  <div className="grow">
                    <div className="name">{u.name}</div>
                    <div className="row" style={{ gap: 6, marginTop: 2 }}>
                      {u.isDefault && <span className="badge brand">You</span>}
                      {net === 0 ? <span className="badge">All clear</span> : net > 0 ? <span className="badge pos">Will get money</span> : <span className="badge neg">Needs to pay</span>}
                    </div>
                  </div>
                  <Money paise={net} signed className="bold" />
                </div>
                <div className="figures">
                  <div>
                    <span>Paid</span>
                    <b>{formatINR(t?.paid ?? 0)}</b>
                  </div>
                  <div>
                    <span>Part</span>
                    <b>{formatINR(t?.share ?? 0)}</b>
                  </div>
                  <div>
                    <span>Paid back</span>
                    <b>{formatINR((t?.settledPaid ?? 0) + (t?.settledReceived ?? 0))}</b>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
