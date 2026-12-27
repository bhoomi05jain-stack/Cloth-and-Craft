import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

export const classifyRouter = Router();
export const uploadRouter = Router();

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';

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
  else cb(new Error('Only JPG, PNG, and WEBP images are supported.'));
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }
});

// POST /api/garments/upload - Upload image file durably
uploadRouter.post('/upload', authMiddleware, upload.single('image'), (req: AuthRequest, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ error: true, message: 'No image file provided' });
  }
  const imageUrl = `/uploads/${req.file.filename}`;
  res.json({ imageUrl, filename: req.file.filename });
});

// POST /api/classify - Proxy image classification to ML service
classifyRouter.post('/classify', authMiddleware, upload.single('image'), async (req: AuthRequest, res: Response) => {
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
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(`${ML_SERVICE_URL}/classify-garment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64_or_url: imageBase64 }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (response.ok) {
      const result = await response.json();
      return res.json(result);
    }

    const errText = await response.text().catch(() => '');
    return res.status(response.status).json({
      error: true,
      needs_manual: true,
      message: errText || `ML service returned ${response.status}`
    });
  } catch (err: any) {
    return res.json({
      error: false,
      needs_manual: true,
      is_valid_clothing: null,
      category: 'tops',
      subcategory: 'unknown',
      confidence: 0,
      message: 'ML service is currently unavailable. Please confirm the category manually.'
    });
  }
});
