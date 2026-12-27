import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { store, LaundryStatus } from '../lib/store';

export const laundryRouter = Router();

const VALID_STATUSES: LaundryStatus[] = [
  'CLEAN',
  'WORN',
  'IN_LAUNDRY',
  'WASHING',
  'DRYING',
  'READY_TO_WEAR',
  'DAMAGED'
];
const IN_LAUNDRY_SET = new Set<string>(['IN_LAUNDRY', 'WASHING', 'DRYING', 'DAMAGED']);

function normalizeStatus(raw: string): LaundryStatus | null {
  const upper = String(raw || '').toUpperCase().replace(/\s+/g, '_');
  if (upper === 'DIRTY') return 'WORN';
  if (upper === 'DRY_CLEANING') return 'IN_LAUNDRY';
  if (upper === 'STORED' || upper === 'AVAILABLE') return 'CLEAN';
  if (upper === 'UNAVAILABLE') return 'DAMAGED';
  return VALID_STATUSES.includes(upper as LaundryStatus) ? (upper as LaundryStatus) : null;
}

// GET /api/laundry - List user's garments and laundry summary
laundryRouter.get('/', authMiddleware, (req: AuthRequest, res: Response) => {
  const userGarments = store.garmentsFor(req.userId!);
  const inLaundry = userGarments.filter((g) => IN_LAUNDRY_SET.has(g.laundryStatus));
  const clean = userGarments.filter((g) => !IN_LAUNDRY_SET.has(g.laundryStatus));
  const reminder =
    inLaundry.length >= 3
      ? `${inLaundry.length} pieces are in wash — great time to run a cycle.`
      : inLaundry.length > 0
        ? `${inLaundry.length} piece${inLaundry.length === 1 ? '' : 's'} currently unavailable for outfit generation.`
        : 'All pieces are clean and ready to style.';

  res.json({
    summary: {
      total: userGarments.length,
      cleanCount: clean.length,
      inLaundry: inLaundry.length,
      laundryCount: inLaundry.length,
      reminder
    },
    items: userGarments,
    inLaundry,
    clean
  });
});

function updateGarmentStatus(req: AuthRequest, res: Response, garmentId: string, rawStatus: string, reason?: string) {
  const status = normalizeStatus(rawStatus);
  if (!status) {
    return res.status(400).json({ error: true, message: `Invalid status. Valid: ${VALID_STATUSES.join(', ')}` });
  }

  const garment = store.garments.get(garmentId);
  if (!garment || garment.ownerId !== req.userId) {
    return res.status(404).json({ error: true, message: 'Garment not found' });
  }

  const previousStatus = garment.laundryStatus;
  garment.laundryStatus = status;
  if (IN_LAUNDRY_SET.has(status) && !IN_LAUNDRY_SET.has(previousStatus)) {
    garment.daysInLaundry = Math.max(garment.daysInLaundry, 1);
  } else if (!IN_LAUNDRY_SET.has(status)) {
    garment.daysInLaundry = 0;
  }

  store.garments.set(garmentId, garment);
  store.statusHistory.push({
    garmentId,
    previousStatus,
    newStatus: status,
    changedAt: new Date().toISOString(),
    reason
  });
  store.refreshEventConflicts(req.userId!);

  return res.json({ ...garment, garment, message: `Status updated to ${status}` });
}

// PATCH /api/laundry/:id - Update garment laundry status
laundryRouter.patch('/:id', authMiddleware, (req: AuthRequest, res: Response) => {
  const { status, laundryStatus, reason } = req.body || {};
  return updateGarmentStatus(req, res, req.params.id, status || laundryStatus, reason);
});

// POST /api/laundry/update-status - Legacy alias
laundryRouter.post('/update-status', authMiddleware, (req: AuthRequest, res: Response) => {
  const { garmentId, status, laundryStatus, reason } = req.body || {};
  return updateGarmentStatus(req, res, garmentId, status || laundryStatus, reason);
});
