import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { FlatLayCard } from '../components/FlatLayCard';

export function HomeDashboard() {
  const daily = useQuery({ queryKey: ['daily'], queryFn: () => api<any>('/api/daily-outfit') });
  const stats = useQuery({ queryKey: ['stats'], queryFn: () => api<any>('/api/stats') });
  const outfit = daily.data?.outfit;

  return (
    <div className="p-5 space-y-5 pb-28">
      <header className="flex justify-between items-start">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-rose font-bold">Daily stylist</p>
          <h1 className="font-serif text-3xl">Today’s look</h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs bg-white border border-[#EBE5DF] rounded-full px-3 py-1">☀️ 22°C</span>
          <Link to="/profile" className="text-xs bg-white border border-[#EBE5DF] rounded-full px-2.5 py-1 font-semibold">
            Profile
          </Link>
        </div>
      </header>

      {outfit ? (
        <FlatLayCard
          items={outfit.itemIds?.map((i: any) => ({ garment: i.garment || i, slotType: i.slotType })) || []}
          score={outfit.matchScore}
          name={outfit.name}
        />
      ) : (
        <div className="rounded-3xl bg-white border border-dashed border-[#EBE5DF] p-6 text-center space-y-2">
          <p className="font-serif text-xl">Build your capsule</p>
          <p className="text-xs text-stone-500">Upload a top and a bottom to unlock AI daily styling.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Link to="/wardrobe" className="rounded-2xl bg-white border border-[#EBE5DF] p-4">
          <p className="text-xs text-stone-500">Total wardrobe</p>
          <p className="font-serif text-xl">{stats.data?.totalGarments ?? 0} pieces</p>
        </Link>
        <Link to="/favorites" className="rounded-2xl bg-white border border-[#EBE5DF] p-4">
          <p className="text-xs text-stone-500">Saved outfits</p>
          <p className="font-serif text-xl">{stats.data?.savedOutfits ?? 0} looks</p>
        </Link>
        <Link to="/generate" className="rounded-2xl bg-charcoal text-white p-4">
          <p className="text-xs text-sage">Mood studio</p>
          <p className="font-serif text-xl">Generate</p>
        </Link>
        <Link to="/laundry" className="rounded-2xl bg-white border border-[#EBE5DF] p-4">
          <p className="text-xs text-stone-500">Laundry</p>
          <p className="font-serif text-xl">{stats.data?.laundryCount ?? 0} in wash</p>
        </Link>
      </div>
      <Link to="/add" className="block text-center text-sm font-semibold text-sage">Quick upload a garment →</Link>
    </div>
  );
}
