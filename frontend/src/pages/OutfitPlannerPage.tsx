import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export function OutfitPlannerPage() {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [occasion, setOccasion] = useState('Casual');
  const [error, setError] = useState('');

  const events = useQuery({ queryKey: ['planner'], queryFn: () => api<any>('/api/planner') });
  const create = useMutation({
    mutationFn: () =>
      api('/api/planner', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim() || 'Planned look', date, occasion })
      }),
    onSuccess: () => {
      setTitle('');
      setError('');
      qc.invalidateQueries({ queryKey: ['planner'] });
    },
    onError: (e: Error) => setError(e.message)
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/planner/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['planner'] })
  });

  const items = events.data?.items || [];

  return (
    <div className="p-5 space-y-4 pb-28">
      <h1 className="font-serif text-3xl">Outfit planner</h1>
      <p className="text-xs uppercase tracking-widest text-stone-500">Editorial calendar</p>
      <div className="rounded-2xl bg-white border border-[#EBE5DF] p-3 space-y-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Event title (e.g. Friday pitch)"
          className="w-full rounded-xl border border-[#EBE5DF] px-3 py-2 text-sm"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-xl border border-[#EBE5DF] px-2 py-2 text-xs"
          />
          <input
            value={occasion}
            onChange={(e) => setOccasion(e.target.value)}
            placeholder="Occasion"
            className="w-full rounded-xl border border-[#EBE5DF] px-3 py-2 text-xs"
          />
        </div>
        {error && <p className="text-xs text-rose">{error}</p>}
        <button
          type="button"
          disabled={create.isPending}
          onClick={() => create.mutate()}
          className="w-full bg-charcoal text-white rounded-xl py-2.5 text-sm font-bold disabled:opacity-60"
        >
          {create.isPending ? 'Adding…' : 'Add event'}
        </button>
      </div>
      <div className="space-y-2">
        {!events.isLoading && !items.length && (
          <p className="text-xs text-stone-500 text-center py-4">No planned events yet.</p>
        )}
        {items.map((e: any) => (
          <div key={e.id} className="rounded-2xl bg-white border border-[#EBE5DF] p-3">
            <div className="flex justify-between items-start gap-2">
              <div>
                <p className="font-bold text-sm">{e.title}</p>
                <p className="text-xs text-stone-500">{e.date} · {e.occasion}</p>
              </div>
              <div className="flex items-center gap-2">
                {e.hasConflict && <span className="text-[10px] font-bold bg-rose/40 text-charcoal px-2 py-0.5 rounded-full">Conflict</span>}
                <button
                  type="button"
                  onClick={() => remove.mutate(e.id)}
                  className="text-[10px] text-stone-500 underline"
                >
                  Delete
                </button>
              </div>
            </div>
            {e.conflictDetails && <p className="text-[10px] text-rose mt-1">{e.conflictDetails}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
