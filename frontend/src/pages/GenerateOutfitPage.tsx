import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../api/client';
import { FlatLayCard } from '../components/FlatLayCard';

const MOODS = ['Confident', 'Calm', 'Playful', 'Romantic', 'Professional', 'Cozy'];
const EVENTS = ['Office', 'Brunch', 'Casual outing', 'Date Night', 'Wedding', 'Travel'];

export function GenerateOutfitPage() {
  const [mood, setMood] = useState('Confident');
  const [occasion, setOccasion] = useState('Office');
  const [color, setColor] = useState('Ivory');
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [looks, setLooks] = useState<any[]>([]);
  const generate = useMutation({
    mutationFn: () =>
      api<any>('/api/outfits/generate', {
        method: 'POST',
        body: JSON.stringify({ moods: [mood], occasion, preferredColors: [color], maxRecommendations: 4 })
      }),
    onSuccess: (data) => setLooks(data.items || [])
  });
  const swap = useMutation({
    mutationFn: ({ id, slot }: { id: string; slot: string }) =>
      api<any>(`/api/outfits/${id}/regenerate-item`, { method: 'POST', body: JSON.stringify({ slotType: slot }) }),
    onSuccess: (res, vars) => {
      if (res?.outfit) {
        setLooks((prev) => prev.map((l) => (l.id === vars.id ? res.outfit : l)));
      }
    }
  });

  return (
    <div className="p-5 space-y-4 pb-28">
      <h1 className="font-serif text-3xl">Generate my outfit</h1>
      <p className="text-xs text-stone-500">Your mood. Your style. Your outfit.</p>
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {MOODS.map((m) => (
          <button key={m} onClick={() => setMood(m)} className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap ${mood === m ? 'bg-charcoal text-white' : 'bg-white border border-[#EBE5DF]'}`}>
            {m}
          </button>
        ))}
      </div>
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {EVENTS.map((e) => (
          <button key={e} onClick={() => setOccasion(e)} className={`px-3 py-1.5 rounded-full text-xs font-semibold ${occasion === e ? 'bg-sage text-charcoal' : 'bg-white border border-[#EBE5DF]'}`}>
            {e}
          </button>
        ))}
      </div>
      <input value={color} onChange={(e) => setColor(e.target.value)} className="w-full rounded-xl border border-[#EBE5DF] px-3 py-2 text-sm" placeholder="Preferred color" />
      <button onClick={() => generate.mutate()} className="w-full bg-charcoal text-white rounded-2xl py-3 font-bold">
        {generate.isPending ? 'Styling…' : 'Generate my outfit'}
      </button>
      {generate.isError && <p className="text-xs text-rose">{(generate.error as Error).message}</p>}
      {generate.data?.message && !looks.length && (
        <p className="text-xs text-stone-600 rounded-xl bg-white border border-[#EBE5DF] p-3">{generate.data.message}</p>
      )}
      {looks.map((look: any) => {
        const isSaved = savedIds.includes(look.id) || look.isFavorite;
        return (
          <div key={look.id} className="space-y-2">
            <FlatLayCard items={look.items} score={look.matchScore} name={look.name} onSwap={(slot) => swap.mutate({ id: look.id, slot })} />
            <p className="text-xs text-stone-600">{look.explanation}</p>
            <button
              className="text-xs font-bold underline"
              onClick={async () => {
                const res = await api<any>(`/api/outfits/${look.id}/favorite`, { method: 'POST' });
                setSavedIds((prev) =>
                  res.isFavorite ? [...new Set([...prev, look.id])] : prev.filter((id) => id !== look.id)
                );
              }}
            >
              {isSaved ? 'Saved in Style Vault ✓' : 'Save to Style Vault'}
            </button>
          </div>
        );
      })}
    </div>
  );
}
