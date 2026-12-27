import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { createGarmentSchema } from '../schemas/zod.schemas';
import { store } from '../lib/store';
import { id } from '../lib/ids';

export const garmentsRouter = Router();

// GET /api/garments - List user's garments (optionally filtered by category/q)
garmentsRouter.get('/', authMiddleware, (req: AuthRequest, res: Response) => {
  let items = store.garmentsFor(req.userId!);
  const { category, q } = req.query as { category?: string; q?: string };
  if (category && category !== 'all') {
    items = items.filter(g => g.category.toLowerCase() === category.toLowerCase());
  }
  if (q) {
    const search = q.toLowerCase();
    items = items.filter(g =>
      g.name.toLowerCase().includes(search) ||
      g.category.toLowerCase().includes(search) ||
      (g.subcategory || '').toLowerCase().includes(search) ||
      g.primaryColor.toLowerCase().includes(search)
    );
  }
  res.json({ items, total: items.length });
});

// GET /api/garments/:id - Garment details
garmentsRouter.get('/:id', authMiddleware, (req: AuthRequest, res: Response) => {
  const garment = store.garments.get(req.params.id);
  if (!garment || garment.ownerId !== req.userId) {
    return res.status(404).json({ error: true, message: 'Garment not found' });
  }
  res.json(garment);
});

// POST /api/garments - Add garment (JSON body)
garmentsRouter.post('/', authMiddleware, (req: AuthRequest, res: Response) => {
  try {
    const data = createGarmentSchema.parse(req.body);
    const newId = id('garment');
    const now = new Date().toISOString();
    const garment = {
      id: newId,
      ownerId: req.userId!,
      name: data.name,
      category: data.category,
      subcategory: data.subcategory,
      primaryColor: data.primaryColor,
      colorHex: data.colorHex || '#CCCCCC',
      pattern: data.pattern || 'Solid',
      material: data.material,
      season: data.season || [],
      styleTags: data.styleTags || [],
      occasionTags: data.occasionTags || [],
      laundryStatus: data.laundryStatus || 'CLEAN',
      wearCount: 0,
      daysInLaundry: 0,
      imageUrl: data.imageUrl,
      createdAt: now
    } as const;
    store.garments.set(newId, garment as any);
    res.status(201).json(garment);
  } catch (err: any) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: true, message: 'Validation failed', details: err.errors });
    }
    res.status(500).json({ error: true, message: err.message });
  }
});

// PATCH /api/garments/:id - Partial update
garmentsRouter.patch('/:id', authMiddleware, (req: AuthRequest, res: Response) => {
  const existing = store.garments.get(req.params.id);
  if (!existing || existing.ownerId !== req.userId) {
    return res.status(404).json({ error: true, message: 'Garment not found' });
  }
  const updated = { ...existing, ...req.body, id: existing.id, ownerId: existing.ownerId };
  store.garments.set(existing.id, updated as any);
  store.refreshEventConflicts(req.userId!);
  res.json(updated);
});

// PUT /api/garments/:id - Full update (alias)
garmentsRouter.put('/:id', authMiddleware, (req: AuthRequest, res: Response) => {
  const existing = store.garments.get(req.params.id);
  if (!existing || existing.ownerId !== req.userId) {
    return res.status(404).json({ error: true, message: 'Garment not found' });
  }
  const updated = { ...existing, ...req.body, id: existing.id, ownerId: existing.ownerId };
  store.garments.set(existing.id, updated as any);
  res.json(updated);
});

// POST /api/garments/:id/analyze-image - Analyze garment image via ML service (with graceful fallback)
garmentsRouter.post('/:id/analyze-image', authMiddleware, async (req: AuthRequest, res: Response) => {
  const existing = store.garments.get(req.params.id);
  if (!existing || existing.ownerId !== req.userId) {
    return res.status(404).json({ error: true, message: 'Garment not found' });
  }
  const mlUrl = process.env.ML_SERVICE_URL || 'http://localhost:8000';
  const imageBase64 = req.body?.imageBase64 || existing.imageUrl;
  if (imageBase64 && imageBase64.startsWith('data:')) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const mlRes = await fetch(`${mlUrl}/classify-garment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_base64_or_url: imageBase64 }),
        signal: controller.signal
      });
      clearTimeout(timeout);
      if (mlRes.ok) {
        const analysis = await mlRes.json();
        return res.json({ analysis });
      }
    } catch {
      // fall through to manual confirmation response
    }
  }
  return res.json({
    analysis: {
      category: existing.category,
      subcategory: existing.subcategory || existing.name,
      dominant_color: existing.primaryColor,
      color_hex: existing.colorHex,
      pattern: existing.pattern,
      needs_manual: true,
      message: 'ML service unavailable or no image data provided; please confirm attributes manually.'
    }
  });
});

// DELETE /api/garments/:id - Delete garment
garmentsRouter.delete('/:id', authMiddleware, (req: AuthRequest, res: Response) => {
  const existing = store.garments.get(req.params.id);
  if (!existing || existing.ownerId !== req.userId) {
    return res.status(404).json({ error: true, message: 'Garment not found' });
  }
  store.garments.delete(req.params.id);
  res.json({ message: 'Garment deleted successfully' });
});
