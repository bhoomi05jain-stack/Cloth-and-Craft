import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { CameraUploader } from '../components/CameraUploader';

const CATEGORIES = ['tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'bags', 'accessories'];

export function AddClothesPage() {
  const nav = useNavigate();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [form, setForm] = useState({
    name: '',
    category: 'tops',
    primaryColor: 'Ivory',
    colorHex: '#F7F5F0',
    pattern: 'Solid',
    material: 'Cotton',
    imageUrl: ''
  });
  const [status, setStatus] = useState<'idle' | 'analyzing' | 'saving' | 'saved' | 'error'>('idle');
  const [mlMessage, setMlMessage] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function handleFileSelect(file: File | null) {
    if (!file) return;
    setSelectedFile(file);
    setError('');
    setSavedReset();
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      setForm((f) => ({ ...f, name: f.name || file.name.replace(/\.[^.]+$/, '') }));
    };
    reader.readAsDataURL(file);
  }

  function setSavedReset() {
    setStatus('idle');
    setMlMessage('');
    setConfidence(null);
  }

  async function analyze() {
    if (!selectedFile && !previewUrl) {
      setError('Please select or capture a clothing photo first.');
      return;
    }
    setStatus('analyzing');
    setError('');
    setMlMessage('');
    try {
      let result: any;
      if (selectedFile) {
        const fd = new FormData();
        fd.append('image', selectedFile);
        result = await api<any>('/api/classify', { method: 'POST', body: fd });
      } else {
        result = await api<any>('/api/classify', {
          method: 'POST',
          body: JSON.stringify({ imageBase64: previewUrl })
        });
      }

      const detectedColor = result.dominant_color;
      const detectedHex = result.color_hex;
      const detectedPattern = result.pattern;
      const detectedCategory =
        result.category && result.category !== 'other' && result.category !== 'not_clothing'
          ? result.category
          : undefined;

      setForm((f) => ({
        ...f,
        name:
          f.name ||
          (result.subcategory && result.subcategory !== 'Manual Confirmation Required'
            ? result.subcategory
            : ''),
        category: detectedCategory || f.category,
        primaryColor: detectedColor || f.primaryColor,
        colorHex: detectedHex || f.colorHex,
        pattern: detectedPattern && detectedPattern !== 'Unknown' ? detectedPattern : f.pattern
      }));

      const rawConfidence =
        typeof result.confidence_score === 'number'
          ? result.confidence_score
          : typeof result.confidence === 'number'
            ? result.confidence
            : null;
      setConfidence(rawConfidence !== null && rawConfidence > 0 ? Math.round(rawConfidence * 100) : null);

      if (result.is_clothing === false) {
        setMlMessage("We couldn't identify clothing in this image. Please upload a valid clothing photograph.");
      } else if (result.model_type === 'lightweight_pixel_analyzer') {
        setMlMessage(
          `Detected color (${detectedColor || 'unknown'}, ${detectedHex || ''}) and pattern (${detectedPattern || 'unknown'}) from image pixels. Full AI categorization is disabled in lightweight mode — please confirm the category manually.`
        );
      } else if (result.needs_manual || result.needs_review) {
        setMlMessage(result.message || 'Please review and confirm the clothing category manually.');
      } else {
        setMlMessage('Attributes detected — review and save below.');
      }
      setStatus('idle');
    } catch (e: any) {
      setMlMessage(e.message || 'Could not classify automatically; please fill details manually.');
      setStatus('idle');
    }
  }

  async function save() {
    if (!form.name.trim()) {
      setError('Please enter a name for this garment.');
      return;
    }
    setStatus('saving');
    setError('');
    try {
      let imageUrl = form.imageUrl || previewUrl;
      if (selectedFile) {
        try {
          const fd = new FormData();
          fd.append('image', selectedFile);
          const uploaded = await api<any>('/api/garments/upload', { method: 'POST', body: fd });
          if (uploaded.imageUrl) imageUrl = uploaded.imageUrl;
        } catch {
          // keep data URL preview if disk upload fails
        }
      }
      await api('/api/garments', {
        method: 'POST',
        body: JSON.stringify({ ...form, imageUrl })
      });
      setStatus('saved');
    } catch (e: any) {
      setError(e.message || 'Failed to save garment.');
      setStatus('error');
    }
  }

  return (
    <div className="p-5 space-y-4 pb-28">
      <header>
        <p className="text-[10px] uppercase tracking-widest text-rose font-bold">Upload & classify</p>
        <h1 className="font-serif text-3xl">Add clothes</h1>
      </header>

      <CameraUploader
        onCapture={(url) => {
          setPreviewUrl(url);
          setSelectedFile(null);
          setForm((f) => ({ ...f, imageUrl: url }));
        }}
      />

      <label className="block rounded-2xl border border-dashed border-sage bg-white p-4 text-center cursor-pointer">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
        />
        <p className="text-xs font-bold">{selectedFile ? selectedFile.name : 'Choose JPG, PNG, or WEBP photo'}</p>
        <p className="text-[10px] text-stone-500 mt-1">Max 10 MB</p>
      </label>

      {previewUrl && (
        <div className="rounded-2xl overflow-hidden border border-[#EBE5DF] bg-white">
          <img src={previewUrl} alt="Preview" className="w-full h-44 object-cover" />
        </div>
      )}

      {mlMessage && (
        <div className="rounded-xl bg-sage/20 border border-sage/40 px-3 py-2 text-xs text-charcoal">
          <p>{mlMessage}</p>
          {confidence !== null && <p className="font-bold mt-1">Confidence: {confidence}%</p>}
        </div>
      )}

      {error && <p className="text-xs text-rose font-semibold">{error}</p>}

      <input
        className="w-full rounded-xl border border-[#EBE5DF] bg-white px-3 py-2 text-sm"
        placeholder="Garment name (e.g. Ivory Silk Blouse)"
        value={form.name}
        onChange={(e) => setForm({ ...form, name: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-2">
        <select
          className="w-full rounded-xl border border-[#EBE5DF] bg-white px-3 py-2 text-sm capitalize"
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <input
          className="w-full rounded-xl border border-[#EBE5DF] bg-white px-3 py-2 text-sm"
          placeholder="Color"
          value={form.primaryColor}
          onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input
          className="w-full rounded-xl border border-[#EBE5DF] bg-white px-3 py-2 text-sm"
          placeholder="Material (e.g. Cotton)"
          value={form.material}
          onChange={(e) => setForm({ ...form, material: e.target.value })}
        />
        <input
          className="w-full rounded-xl border border-[#EBE5DF] bg-white px-3 py-2 text-sm"
          placeholder="Pattern (e.g. Solid)"
          value={form.pattern}
          onChange={(e) => setForm({ ...form, pattern: e.target.value })}
        />
      </div>

      <button
        type="button"
        disabled={status === 'analyzing'}
        className="w-full border border-[#EBE5DF] bg-white rounded-2xl py-3 text-sm font-bold disabled:opacity-60"
        onClick={analyze}
      >
        {status === 'analyzing' ? 'Analyzing photo…' : 'Run AI attributes'}
      </button>
      <button
        type="button"
        disabled={status === 'saving'}
        className="w-full bg-charcoal text-white rounded-2xl py-3 text-sm font-bold disabled:opacity-60"
        onClick={save}
      >
        {status === 'saving' ? 'Saving…' : 'Save to closet'}
      </button>

      {status === 'saved' && (
        <div className="rounded-xl bg-sage/25 p-3 text-center space-y-2">
          <p className="text-xs font-bold text-charcoal">Saved to your digital wardrobe.</p>
          <button
            type="button"
            onClick={() => nav('/wardrobe')}
            className="text-xs font-bold underline"
          >
            View my closet →
          </button>
        </div>
      )}
    </div>
  );
}
