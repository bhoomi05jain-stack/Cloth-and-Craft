import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

export const classifyRouter = Router();
export const uploadRouter = Router();

const ML_SERVICE_URL = (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, '');
const ML_TIMEOUT_MS = Number(process.env.ML_TIMEOUT_MS || 25000);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    cb(null, `${unique}${ext}`);
  }
});

const fileFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (allowed.includes(file.mimetype)) cb(null, true);
  else {
    const err = new Error('Only JPG, PNG, and WEBP images are supported.') as Error & { statusCode?: number };
    err.statusCode = 400;
    cb(err);
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }
});

function safeUnlink(filePath?: string) {
  if (!filePath) return;
  try {
    fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup errors
  }
}

// POST /api/garments/upload - Upload image file
uploadRouter.post('/upload', authMiddleware, upload.single('image'), (req: AuthRequest, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ error: true, message: 'No image file provided' });
  }
  const imageUrl = `/uploads/${req.file.filename}`;
  res.json({ imageUrl, filename: req.file.filename });
});

// POST /api/classify - Proxy image classification to ML service
classifyRouter.post('/classify', authMiddleware, upload.single('image'), async (req: AuthRequest, res: Response) => {
  const tempPath = req.file?.path;
  try {
    let imageBase64: string | undefined;
    if (req.file) {
      const buf = fs.readFileSync(req.file.path);
      const ext = path.extname(req.file.originalname).toLowerCase().replace('.', '');
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      imageBase64 = `data:${mime};base64,${buf.toString('base64')}`;
    } else if (req.body?.imageBase64) {
      imageBase64 = req.body.imageBase64;
    } else if (req.body?.image_base64_or_url) {
      imageBase64 = req.body.image_base64_or_url;
    }

    if (!imageBase64) {
      return res.status(400).json({ error: true, message: 'No image provided for classification' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ML_TIMEOUT_MS);
    const response = await fetch(`${ML_SERVICE_URL}/classify-garment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64_or_url: imageBase64 }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (response.ok) {
      const result: Record<string, unknown> = (await response.json()) as Record<string, unknown>;
      return res.json(result);
    }

    const errText = await response.text().catch(() => '');
    return res.status(response.status).json({
      error: true,
      needs_manual: true,
      message: errText || `ML service returned ${response.status}`
    });
  } catch {
    return res.json({
      error: false,
      needs_manual: true,
      needs_review: true,
      is_clothing: null,
      category: 'other',
      subcategory: 'Manual Confirmation Required',
      confidence_score: 0,
      model_type: 'unavailable',
      message: 'ML service is currently unavailable. Please confirm the category and color manually.'
    });
  } finally {
    safeUnlink(tempPath);
  }
});
