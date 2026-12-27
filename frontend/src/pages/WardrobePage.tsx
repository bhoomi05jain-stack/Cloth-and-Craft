import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, resolveAssetUrl } from '../api/client';

const TABS = ['all', 'tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'bags', 'accessories'];
const STATUSES = ['CLEAN', 'IN_LAUNDRY', 'DRYING', 'WORN', 'READY_TO_WEAR', 'DAMAGED'];

export function WardrobePage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [isolated, setIsolated] = useState(false);

  const garments = useQuery({
    queryKey: ['garments', tab, q],
    queryFn: () => api<any>(`/api/garments?category=${tab}&q=${encodeURIComponent(q)}`)
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api<any>(`/api/laundry/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['garments'] });
      qc.invalidateQueries({ queryKey: ['laundry'] });
      qc.invalidateQueries({ queryKey: ['planner'] });
      setSelected((prev: any) => (prev ? { ...prev, laundryStatus: updated.laundryStatus } : null));
    }
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/garments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['garments'] });
      qc.invalidateQueries({ queryKey: ['laundry'] });
      setSelected(null);
    }
  });

  const items = garments.data?.items || [];

  return (
    <div className="p-5 pb-28">
      <div className="flex items-center justify-between mb-3">
        <h1 className="font-serif text-3xl">My closet</h1>
        <Link to="/add" className="text-xs font-bold bg-charcoal text-white rounded-full px-3 py-1.5">
          + Add
        </Link>
      </div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by name, color, or category"
        className="w-full mb-3 rounded-xl border border-[#EBE5DF] bg-white px-3 py-2 text-sm"
      />
      <div className="flex gap-2 overflow-x-auto no-scrollbar mb-4">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1 rounded-full text-xs font-semibold capitalize whitespace-nowrap ${tab === t ? 'bg-charcoal text-white' : 'bg-white border border-[#EBE5DF]'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {garments.isLoading && <p className="text-xs text-stone-500 py-8 text-center">Loading wardrobe…</p>}
      {!garments.isLoading && !items.length && (
        <div className="rounded-2xl bg-white border border-dashed border-[#EBE5DF] p-6 text-center space-y-2">
          <p className="text-sm font-semibold">No garments here yet.</p>
          <Link to="/add" className="inline-block text-xs font-bold text-sage underline">
            Upload your first piece →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        {items.map((g: any) => (
          <button key={g.id} onClick={() => setSelected(g)} className="rounded-2xl overflow-hidden bg-white border border-[#EBE5DF] text-left">
            <div className="h-28" style={{ background: g.colorHex || '#E8E0D5' }}>
              {g.imageUrl && <img src={resolveAssetUrl(g.imageUrl)} alt={g.name} className="w-full h-full object-cover" />}
            </div>
            <div className="p-2">
              <p className="text-xs font-bold line-clamp-2">{g.name}</p>
              <p className="text-[10px] text-stone-500">{g.category} · {g.laundryStatus.replace('_', ' ')}</p>
            </div>
          </button>
        ))}
      </div>

      {selected && (
        <div className="fixed inset-0 bg-black/40 z-40 flex items-end justify-center" onClick={() => setSelected(null)}>
          <div className="bg-ivory w-full max-w-[420px] rounded-t-3xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <div>
                <h2 className="font-serif text-2xl">{selected.name}</h2>
                <p className="text-xs text-stone-500 capitalize">
                  {selected.category} · {selected.primaryColor}{selected.material ? ` · ${selected.material}` : ''}
                </p>
              </div>
              <button onClick={() => setSelected(null)} className="text-xs font-bold text-stone-500">Close</button>
            </div>

            <label className="block text-xs font-semibold">
              Availability status
              <select
                className="mt-1 w-full rounded-xl border border-[#EBE5DF] bg-white px-3 py-2 text-sm"
                value={selected.laundryStatus}
                onChange={(e) => updateStatus.mutate({ id: selected.id, status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{s.replace('_', ' ')}</option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={isolated} onChange={(e) => setIsolated(e.target.checked)} />
              Background removal preview
            </label>
            <div
              className={`h-36 rounded-2xl overflow-hidden ${isolated ? 'bg-transparent border border-dashed border-sage' : ''}`}
              style={{ background: isolated ? undefined : selected.colorHex || '#E8E0D5' }}
            >
              {selected.imageUrl && <img src={resolveAssetUrl(selected.imageUrl)} alt={selected.name} className="w-full h-full object-contain" />}
            </div>

            <button
              type="button"
              onClick={() => remove.mutate(selected.id)}
              disabled={remove.isPending}
              className="w-full rounded-xl border border-rose/60 text-charcoal py-2 text-xs font-bold"
            >
              {remove.isPending ? 'Removing…' : 'Delete garment'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
