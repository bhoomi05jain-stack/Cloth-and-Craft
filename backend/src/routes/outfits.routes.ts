import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { generateOutfitSchema, outfitFeedbackSchema } from '../schemas/zod.schemas';
import { store, Garment, Outfit } from '../lib/store';
import { generateLocalOutfits, UNAVAILABLE } from '../lib/ranking';
import { id } from '../lib/ids';

export const outfitsRouter = Router();

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';

function slotForCategory(category: string): string {
  const c = category.toLowerCase();
  if (['tops', 'top', 'shirt', 't-shirt', 'blouse', 'hoodie', 'kurti'].includes(c)) return 'TOP';
  if (['bottoms', 'bottom', 'jeans', 'pants', 'skirt', 'trousers', 'shorts'].includes(c)) return 'BOTTOM';
  if (['dresses', 'dress', 'traditional', 'gown'].includes(c)) return 'DRESS';
  if (['outerwear', 'jacket', 'coat', 'blazer', 'sweater'].includes(c)) return 'OUTERWEAR';
  if (['shoes', 'footwear', 'sneakers', 'heels', 'boots', 'sandals'].includes(c)) return 'SHOE';
  if (['bags', 'bag', 'tote', 'handbag'].includes(c)) return 'BAG';
  return 'ACCESSORY';
}

function hydrateOutfit(outfit: Outfit, userId: string) {
  const items = outfit.itemIds
    .map((entry) => {
      const garment = store.garments.get(entry.garmentId);
      return garment ? { garmentId: entry.garmentId, slotType: entry.slotType, garment } : null;
    })
    .filter(Boolean);
  return {
    ...outfit,
    items,
    isFavorite: store.favorites.has(store.favKey(userId, outfit.id))
  };
}

// GET /api/outfits - List user's generated/saved outfits
outfitsRouter.get('/', authMiddleware, (req: AuthRequest, res: Response) => {
  const userOutfits = [...store.outfits.values()]
    .filter((o) => o.ownerId === req.userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((o) => hydrateOutfit(o, req.userId!));
  res.json({ items: userOutfits, outfits: userOutfits });
});

// POST /api/outfits/generate - Generate outfit recommendations from AVAILABLE garments only
outfitsRouter.post('/generate', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const data = generateOutfitSchema.parse(req.body || {});
    const userId = req.userId!;
    const userGarments = store.garmentsFor(userId);
    const available = userGarments.filter(
      (g) => !UNAVAILABLE.has(g.laundryStatus) && !UNAVAILABLE.has(g.laundryStatus.replace('_', ''))
    );

    if (!available.length) {
      return res.status(200).json({
        items: [],
        outfits: [],
        message: 'No available garments found. Add clothes or mark laundry items as clean first.'
      });
    }

    // Try ML service first, fall back cleanly to local ranking engine
    let generated: any[] | null = null;
    if (process.env.NODE_ENV !== 'test') {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);
        const response = await fetch(`${ML_SERVICE_URL}/recommend-outfits`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: userId,
            mood: data.moods[0] || 'Confident',
            moods: data.moods,
            occasion: data.occasion,
            weather: data.weather || 'Sunny',
            temperature_c: data.temperatureC ?? 22,
            preferred_colors: data.preferredColors,
            colors_to_avoid: data.colorsToAvoid,
            wardrobe_items: available
          }),
          signal: controller.signal
        });
        clearTimeout(timeout);
        if (response.ok) {
          const mlResult: any = await response.json();
          const mlOutfits = mlResult.recommendations || mlResult.outfits || mlResult.items;
          if (Array.isArray(mlOutfits) && mlOutfits.length > 0) {
            generated = mlOutfits;
          }
        }
      } catch {
        // Fall through to local ranking engine
      }
    }

    const rawOutfits =
      generated ||
      generateLocalOutfits(available, {
        occasion: data.occasion,
        moods: data.moods,
        preferredColors: data.preferredColors,
        colorsToAvoid: data.colorsToAvoid,
        weather: data.weather,
        temperatureC: data.temperatureC,
        max: data.maxRecommendations
      });

    // If user has only tops or only bottoms, still avoid returning empty 500
    const saved = rawOutfits.slice(0, data.maxRecommendations).map((rec: any) => {
      const outfitId = id('outfit');
      const itemEntries: { garmentId: string; slotType: string }[] = (rec.items || [])
        .map((it: any) => {
          const garmentId = it.id || it.garmentId || it.garment?.id;
          const g = garmentId ? store.garments.get(garmentId) : undefined;
          if (!g || g.ownerId !== userId || UNAVAILABLE.has(g.laundryStatus)) return null;
          return { garmentId: g.id, slotType: it.slotType || slotForCategory(g.category) };
        })
        .filter(Boolean) as { garmentId: string; slotType: string }[];

      const outfit: Outfit = {
        id: outfitId,
        ownerId: userId,
        name: rec.name || `${data.moods[0] || 'Refined'} ${data.occasion} Look`,
        occasion: rec.occasion || data.occasion,
        mood: rec.mood || data.moods[0] || 'Daily',
        weather: rec.weather || data.weather || 'Sunny 22°C',
        matchScore: typeof rec.matchScore === 'number' ? rec.matchScore : Math.round((rec.totalScore || 0.88) * 1000) / 10,
        explanation: rec.explanation || rec.reasoning || `Curated for ${data.occasion}.`,
        stylingTips: rec.stylingTips || ['Pair with clean neutrals and minimal jewellery.'],
        hairstyleTips: rec.hairstyleTips,
        itemIds: itemEntries,
        accessoryIds: [],
        createdAt: new Date().toISOString()
      };
      store.outfits.set(outfitId, outfit);
      store.history.push({ userId, outfitId, recommendedAt: outfit.createdAt, wasWorn: false });
      return hydrateOutfit(outfit, userId);
    });

    res.json({ items: saved, outfits: saved });
  } catch (err: any) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: true, message: 'Validation failed', details: err.errors });
    }
    res.status(500).json({ error: true, message: err.message });
  }
});

// POST /api/outfits/:id/favorite - Toggle favorite status
outfitsRouter.post('/:id/favorite', authMiddleware, (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const outfit = store.outfits.get(req.params.id);
  if (!outfit || outfit.ownerId !== userId) {
    return res.status(404).json({ error: true, message: 'Outfit not found' });
  }
  const key = store.favKey(userId, outfit.id);
  let isFavorite: boolean;
  if (store.favorites.has(key)) {
    store.favorites.delete(key);
    isFavorite = false;
  } else {
    store.favorites.add(key);
    isFavorite = true;
  }
  res.json({ isFavorite, outfitId: outfit.id });
});

// POST /api/outfits/:id/regenerate-item - Swap one slot in an outfit with another available garment
outfitsRouter.post('/:id/regenerate-item', authMiddleware, (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const outfit = store.outfits.get(req.params.id);
  if (!outfit || outfit.ownerId !== userId) {
    return res.status(404).json({ error: true, message: 'Outfit not found' });
  }
  const slotType = String(req.body?.slotType || 'TOP').toUpperCase();
  const currentEntry = outfit.itemIds.find((i) => i.slotType === slotType);
  const candidates = store.garmentsFor(userId).filter((g: Garment) => {
    if (UNAVAILABLE.has(g.laundryStatus)) return false;
    if (currentEntry && g.id === currentEntry.garmentId) return false;
    return slotForCategory(g.category) === slotType;
  });

  if (!candidates.length) {
    return res.json({ outfit: hydrateOutfit(outfit, userId), message: 'No alternative clean garment for this slot.' });
  }
  const replacement = candidates[Math.floor(Math.random() * candidates.length)];
  if (currentEntry) {
    currentEntry.garmentId = replacement.id;
  } else {
    outfit.itemIds.push({ garmentId: replacement.id, slotType });
  }
  store.outfits.set(outfit.id, outfit);
  res.json({ outfit: hydrateOutfit(outfit, userId) });
});

// POST /api/outfits/feedback - Submit rating/feedback
outfitsRouter.post('/feedback', authMiddleware, (req: AuthRequest, res: Response) => {
  try {
    const data = outfitFeedbackSchema.parse(req.body);
    store.feedback.push({
      userId: req.userId!,
      outfitId: req.body?.outfitId || '',
      rating: data.rating,
      isVibe: data.isVibe,
      comments: data.comments
    });
    res.json({ message: 'Thank you for your feedback!' });
  } catch (err: any) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: true, message: 'Validation failed', details: err.errors });
    }
    res.status(500).json({ error: true, message: err.message });
  }
});
