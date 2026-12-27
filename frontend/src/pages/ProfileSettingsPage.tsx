import { useEffect, useState } from 'react';
import { api } from '../api/client';

const STYLES = ['Clean & Minimal', 'Cute & Girly', 'Dark & Edgy', 'Professional', 'Romantic', 'Cozy'];

export function ProfileSettingsPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [picked, setPicked] = useState<string[]>(['Clean & Minimal']);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api<any>('/api/profile')
      .then((res) => {
        if (!active) return;
        const p = res.profile || {};
        setName(p.name || '');
        setEmail(p.email || '');
        const styles = p.preferences?.preferredStyles || res.preferences?.preferredStyles;
        if (Array.isArray(styles) && styles.length) setPicked(styles);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await api('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          ...(name.trim().length >= 2 ? { name: name.trim() } : {}),
          preferences: { preferredStyles: picked }
        })
      });
      setSaved(true);
    } catch (e: any) {
      setError(e.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="p-5 space-y-4 pb-28">
      <h1 className="font-serif text-3xl">Style DNA</h1>
      {loading && <p className="text-xs text-stone-500">Loading profile…</p>}
      {email && <p className="text-xs text-stone-500">{email}</p>}
      <input
        className="w-full rounded-xl border border-[#EBE5DF] bg-white px-3 py-2 text-sm"
        placeholder="Your name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {STYLES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]))}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold ${picked.includes(s) ? 'bg-charcoal text-white' : 'bg-white border border-[#EBE5DF]'}`}
          >
            {s}
          </button>
        ))}
      </div>
      {error && <p className="text-xs text-rose">{error}</p>}
      <button
        type="button"
        disabled={saving}
        className="w-full bg-charcoal text-white rounded-2xl py-3 font-bold disabled:opacity-60"
        onClick={save}
      >
        {saving ? 'Saving…' : 'Save preferences'}
      </button>
      {saved && <p className="text-xs text-sage font-semibold">Style DNA updated.</p>}
      <p className="text-[11px] text-stone-500">Privacy: garment photos stay scoped to your account.</p>
      <button
        type="button"
        className="text-xs underline"
        onClick={async () => {
          await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
          localStorage.removeItem('cc_token');
          window.location.href = '/login';
        }}
      >
        Log out
      </button>
    </div>
  );
}
