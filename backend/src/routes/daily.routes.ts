import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { createEventSchema, updateProfileSchema } from '../schemas/zod.schemas';
import { store, Outfit } from '../lib/store';
import { generateLocalOutfits, UNAVAILABLE } from '../lib/ranking';
import { id } from '../lib/ids';

function buildDailyOutfit(userId: string, forceNew = false) {
  const today = new Date().toISOString().split('T')[0];
  const existingEntry = store.daily.get(userId);
  if (!forceNew && existingEntry && existingEntry.date === today) {
    const existingOutfit = store.outfits.get(existingEntry.outfitId);
    if (existingOutfit) {
      return hydrateDailyOutfit(existingOutfit);
    }
  }

  const available = store.garmentsFor(userId).filter((g) => !UNAVAILABLE.has(g.laundryStatus));
  const candidates = generateLocalOutfits(available, {
    occasion: 'Everyday',
    moods: ['Minimal', 'Confident'],
    preferredColors: store.preferences.get(userId)?.favoriteColors || [],
    colorsToAvoid: store.preferences.get(userId)?.colorsToAvoid || [],
    weather: 'Sunny, 22°C',
    temperatureC: 22,
    max: 3
  });

  if (!candidates.length) {
    return null;
  }
  const picked = forceNew && candidates.length > 1 ? candidates[Math.floor(Math.random() * candidates.length)] : candidates[0];
  const outfitId = id('outfit');
  const outfit: Outfit = {
    id: outfitId,
    ownerId: userId,
    name: picked.name || "Today's Minimalist Vibe",
    occasion: 'Everyday',
    mood: 'Refined',
    weather: 'Sunny, 22°C',
    matchScore: picked.matchScore,
    explanation: picked.explanation,
    stylingTips: picked.stylingTips,
    itemIds: picked.items.map((g) => ({
      garmentId: g.id,
      slotType: g.category.toLowerCase().includes('top')
        ? 'TOP'
        : g.category.toLowerCase().includes('bottom') || g.category.toLowerCase().includes('jean') || g.category.toLowerCase().includes('pant') || g.category.toLowerCase().includes('skirt')
          ? 'BOTTOM'
          : g.category.toLowerCase().includes('dress')
            ? 'DRESS'
            : g.category.toLowerCase().includes('shoe')
              ? 'SHOE'
              : 'OUTERWEAR'
    })),
    accessoryIds: [],
    createdAt: new Date().toISOString()
  };
  store.outfits.set(outfitId, outfit);
  store.daily.set(userId, { userId, date: today, outfitId, refreshedAt: new Date().toISOString() });
  return hydrateDailyOutfit(outfit);
}

function hydrateDailyOutfit(outfit: Outfit) {
  return {
    ...outfit,
    itemIds: outfit.itemIds.map((entry) => ({
      ...entry,
      garment: store.garments.get(entry.garmentId)
    }))
  };
}

// Daily outfit router
export const dailyRouter = Router();
dailyRouter.get('/', authMiddleware, (req: AuthRequest, res: Response) => {
  const outfit = buildDailyOutfit(req.userId!, false);
  res.json({
    outfit,
    dailyLook: outfit || {
      date: new Date().toISOString().split('T')[0],
      title: "Today's Minimalist Vibe",
      theme: 'Soft Parisian Chic',
      weather: 'Sunny, 22°C',
      quote: 'Add a top and bottom to unlock daily outfit suggestions.',
      items: []
    }
  });
});

dailyRouter.post('/refresh', authMiddleware, (req: AuthRequest, res: Response) => {
  const outfit = buildDailyOutfit(req.userId!, true);
  res.json({ outfit });
});

// Profile router
export const profileRouter = Router();
profileRouter.get('/', authMiddleware, (req: AuthRequest, res: Response) => {
  const user = store.users.get(req.userId!);
  const preferences = store.preferences.get(req.userId!);
  res.json({
    profile: {
      userId: req.userId,
      name: user?.name,
      email: user?.email,
      avatarEmoji: user?.avatarEmoji,
      preferences
    },
    preferences
  });
});

function handleUpdateProfile(req: AuthRequest, res: Response) {
  try {
    const data = updateProfileSchema.parse(req.body || {});
    const user = store.users.get(req.userId!);
    if (user) {
      if (data.name) user.name = data.name;
      if (data.avatarEmoji) user.avatarEmoji = data.avatarEmoji;
      user.updatedAt = new Date().toISOString();
      store.users.set(user.id, user);
    }
    const existingPrefs = store.preferences.get(req.userId!);
    if (data.preferences && existingPrefs) {
      const merged = { ...existingPrefs, ...data.preferences };
      store.preferences.set(req.userId!, merged);
    }
    res.json({
      message: 'Profile updated',
      profile: {
        userId: req.userId,
        name: user?.name,
        email: user?.email,
        avatarEmoji: user?.avatarEmoji,
        preferences: store.preferences.get(req.userId!)
      }
    });
  } catch (err: any) {
    res.status(400).json({ error: true, message: err.message });
  }
}

profileRouter.put('/', authMiddleware, handleUpdateProfile);
profileRouter.patch('/', authMiddleware, handleUpdateProfile);

// Accessories router
export const accessoriesRouter = Router();
accessoriesRouter.get('/', authMiddleware, (req: AuthRequest, res: Response) => {
  const wardrobeAccessories = [...store.accessories.values()].filter((a) => a.ownerId === req.userId);
  res.json({ wardrobeAccessories, accessories: wardrobeAccessories });
});

accessoriesRouter.get('/suggestions', authMiddleware, (req: AuthRequest, res: Response) => {
  const palette = String(req.query.palette || 'ivory,sage');
  res.json({
    palette,
    notes: [
      `Minimal gold or brushed silver pieces complement ${palette.replace(/,/g, ' & ')} tones.`,
      'Keep one focal accessory to maintain an effortless silhouette.'
    ]
  });
});

accessoriesRouter.post('/', authMiddleware, (req: AuthRequest, res: Response) => {
  const accId = id('acc');
  const newAcc = {
    id: accId,
    ownerId: req.userId!,
    name: req.body?.name || 'Accessory',
    category: req.body?.category || 'accessories',
    color: req.body?.color || 'Gold',
    material: req.body?.material,
    styleTags: req.body?.styleTags || [],
    isOwned: req.body?.isOwned ?? true,
    status: req.body?.status || 'CLEAN',
    imageUrl: req.body?.imageUrl
  };
  store.accessories.set(accId, newAcc);
  res.status(201).json({ ...newAcc, accessory: newAcc });
});

// Planner router
export const plannerRouter = Router();
function listEvents(req: AuthRequest, res: Response) {
  store.refreshEventConflicts(req.userId!);
  const items = [...store.events.values()]
    .filter((e) => e.userId === req.userId)
    .sort((a, b) => a.date.localeCompare(b.date));
  res.json({ items, events: items });
}

function createEvent(req: AuthRequest, res: Response) {
  try {
    const data = createEventSchema.parse(req.body || {});
    const evId = id('event');
    const conflict = store.detectConflicts(req.userId!, data.outfitId);
    const ev = {
      id: evId,
      userId: req.userId!,
      title: data.title,
      date: data.date,
      startTime: data.startTime,
      endTime: data.endTime,
      occasion: data.occasion,
      dressCode: data.dressCode,
      notes: data.notes,
      outfitId: data.outfitId,
      hasConflict: conflict.hasConflict,
      conflictDetails: conflict.conflictDetails
    };
    store.events.set(evId, ev);
    res.status(201).json({ ...ev, event: ev });
  } catch (err: any) {
    res.status(400).json({ error: true, message: err.message });
  }
}

plannerRouter.get('/', authMiddleware, listEvents);
plannerRouter.get('/events', authMiddleware, listEvents);
plannerRouter.post('/', authMiddleware, createEvent);
plannerRouter.post('/events', authMiddleware, createEvent);
plannerRouter.delete('/:id', authMiddleware, (req: AuthRequest, res: Response) => {
  const existing = store.events.get(req.params.id);
  if (!existing || existing.userId !== req.userId) {
    return res.status(404).json({ error: true, message: 'Event not found' });
  }
  store.events.delete(req.params.id);
  res.json({ message: 'Event deleted' });
});

// Favorites router
export const favoritesRouter = Router();
favoritesRouter.get('/', authMiddleware, (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const items = [...store.outfits.values()]
    .filter((o) => o.ownerId === userId && store.favorites.has(store.favKey(userId, o.id)))
    .map((o) => ({
      ...o,
      itemIds: o.itemIds.map((entry) => ({
        ...entry,
        garment: store.garments.get(entry.garmentId)
      }))
    }));
  res.json({ items, favorites: items });
});

favoritesRouter.post('/', authMiddleware, (req: AuthRequest, res: Response) => {
  const { outfitId } = req.body || {};
  if (!outfitId) return res.status(400).json({ error: true, message: 'outfitId is required' });
  const key = store.favKey(req.userId!, outfitId);
  store.favorites.add(key);
  res.status(201).json({ outfitId, isFavorite: true });
});

favoritesRouter.delete('/:id', authMiddleware, (req: AuthRequest, res: Response) => {
  store.favorites.delete(store.favKey(req.userId!, req.params.id));
  res.json({ message: 'Favorite removed' });
});
