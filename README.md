# Closet Craft

> **Your Wardrobe. Your Style. Your Outfit.**

Closet Craft is a full-stack digital wardrobe and outfit planning application. Upload garment photos, inspect dominant color and pattern cues via the lightweight ML service, manage laundry availability, plan outfits with conflict detection, and generate outfit combinations from your available wardrobe.

## Live Services (Render)

| Service | URL |
| --- | --- |
| Frontend | https://closetcraft-frontend.onrender.com |
| Backend API | https://closetcraft-backend.onrender.com |
| Backend Health | https://closetcraft-backend.onrender.com/api/health |
| Backend Swagger Docs | https://closetcraft-backend.onrender.com/api/docs |
| ML Service | https://closetcraft-ml.onrender.com |
| ML Health | https://closetcraft-ml.onrender.com/health |

## Features

- **Authentication & Profile:** Register, log in (JWT + `httpOnly` cookie), manage Style DNA preferences, rate-limited auth endpoints.
- **Digital Wardrobe (`My closet`):** Add, search, filter by category, preview with cross-origin asset URL resolution, update availability status, and delete garments.
- **Image Upload & Pixel Analysis:** Multipart upload (`/api/garments/upload`, JPG/PNG/WEBP, 10 MB limit), camera capture, and `/api/classify` proxy to the FastAPI ML service (temp files cleaned up automatically after classification).
- **Laundry Tracker (`Smart wash shield`):** Toggle items between `CLEAN`, `IN_LAUNDRY`, `DRYING`, `WORN`, `READY_TO_WEAR`, and `DAMAGED`. Unavailable items are excluded from outfit generation and flagged in planner conflicts.
- **Mood Studio (`Generate`):** Generate ranked outfit combinations filtered by mood, occasion, and preferred color; swap individual slots in place; save looks to Style Vault.
- **Daily Stylist:** Automatic daily outfit recommendation with refresh and one-click planner scheduling.
- **Outfit Planner:** Add events with custom title, date, and occasion, delete events, and detect laundry conflicts.
- **Style Vault & Accessories:** Saved favorite outfits and color-harmonized accessory suggestions.

## Architecture & Tech Stack

- **Frontend (`/frontend`):** React 18, TypeScript, Vite, Tailwind CSS, React Router v6, TanStack Query.
- **Backend (`/backend`):** Node.js, Express, TypeScript (`Node16`), Zod validation, Helmet, CORS origin enforcement, in-memory rate limiting, Multer uploads, Swagger UI, Vitest + Supertest.
- **ML Service (`/ml-service`):** FastAPI, Pillow, NumPy, Pytest, outfit recommendation engine. Optional CPU-only PyTorch/CLIP stack lives in `ml-service/requirements-clip.txt` (`ENABLE_CLIP=true`).
- **Deployment:** Render Blueprint (`render.yaml`, `plan: free` for backend/ML, static site for frontend).

## ML Service Mode (512 MB Free Tier)

- On Render's 512 MB RAM free tier, `ENABLE_CLIP=false` is set by default.
- **`openai/clip-vit-base-patch32`** (~605 MB weights, ~900 MB–1.4 GB RAM at inference) **cannot fit reliably in 512 MB RAM**, so it is disabled by default.
- In lightweight mode (`model_type: "lightweight_pixel_analyzer"`), `/classify-garment` extracts real **dominant color**, **color HEX**, and **basic pattern** (`Solid` / `Subtle Texture` / `Patterned`) strictly from image pixels (<10 MB RAM) and returns `category: "other"`, `confidence_score: 0.0`, `is_clothing: null`, `needs_review: true`, `needs_manual: true`. It never invents a garment category.
- On hosts with ≥2 GB RAM, install `ml-service/requirements-clip.txt` (CPU-only PyTorch) and set `ENABLE_CLIP=true`.

## Known Free-Tier Limitations

1. **Data persistence:** Runtime routes currently use the unified in-memory `MemoryStore` (`backend/src/lib/store.ts`). Data resets on backend restart/redeploy. A PostgreSQL + Prisma schema is provided at `backend/prisma/schema.prisma` for migrating to durable Postgres (`DATABASE_URL`).
2. **Uploaded image storage:** Local disk uploads (`/uploads`) on Render's free tier are ephemeral and cleared on restart/redeploy. For permanent uploads, configure external object storage (e.g. Cloudflare R2, Cloudinary, or S3).
3. **Cold starts:** Render free services spin down after inactivity; the first request may take 30–60 seconds to wake up.
4. **Full AI classification:** Requires a host with ≥2 GB RAM (to run CLIP lazily with `ENABLE_CLIP=true`).

## Key API Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Backend health check |
| `GET` | `/api/docs` | Public | OpenAPI/Swagger UI |
| `GET` | `/api/stats` | Bearer/Cookie | Wardrobe, laundry, and outfit counts |
| `POST` | `/api/auth/register` | Public | Register a new user (rate-limited) |
| `POST` | `/api/auth/login` | Public | Log in (rate-limited) |
| `GET` | `/api/auth/me` | Bearer/Cookie | Current user profile |
| `GET/PUT/PATCH` | `/api/profile` | Bearer/Cookie | Read or update Style DNA preferences |
| `GET/POST` | `/api/garments` | Bearer/Cookie | List/filter or create garments |
| `GET/PATCH/PUT/DELETE` | `/api/garments/:id` | Bearer/Cookie | Read, update, or delete a garment |
| `POST` | `/api/garments/upload` | Bearer/Cookie | Upload image (`multipart/form-data`, field `image`) |
| `POST` | `/api/classify` | Bearer/Cookie | Proxy classification to ML service (rate-limited) |
| `GET` | `/api/laundry` | Bearer/Cookie | Garments and laundry summary |
| `PATCH` | `/api/laundry/:id` | Bearer/Cookie | Update laundry status & refresh conflicts |
| `GET/POST` | `/api/outfits` / `/api/outfits/generate` | Bearer/Cookie | List or generate outfits (available items only) |
| `POST` | `/api/outfits/:id/favorite` | Bearer/Cookie | Toggle favorite status |
| `POST` | `/api/outfits/:id/regenerate-item` | Bearer/Cookie | Swap one slot in an outfit |
| `GET/POST` | `/api/daily-outfit` / `/api/daily-outfit/refresh` | Bearer/Cookie | Today's outfit |
| `GET/POST/DELETE` | `/api/planner` | Bearer/Cookie | Planned events with laundry conflict checks |
| `GET/POST/DELETE` | `/api/favorites` | Bearer/Cookie | Style Vault saved outfits |

## Environment Variables

### Backend (`closetcraft-backend`)
- `NODE_ENV=production`
- `PORT=4000` (Render overrides as needed)
- `JWT_SECRET` (auto-generated by Render Blueprint)
- `FRONTEND_URL=https://closetcraft-frontend.onrender.com` (comma-separated allowed origins)
- `ML_SERVICE_URL=https://closetcraft-ml.onrender.com`
- `ML_TIMEOUT_MS=25000` (optional)
- `UPLOAD_DIR=uploads`
- `COOKIE_SECURE=true` (recommended on HTTPS cross-origin)
- `DATABASE_URL` (optional; for migrating to PostgreSQL via `backend/prisma/schema.prisma`)

### Frontend (`closetcraft-frontend`)
- `VITE_API_URL=https://closetcraft-backend.onrender.com` (leave empty locally to use Vite proxy)

### ML Service (`closetcraft-ml`)
- `PYTHONUNBUFFERED=1`
- `ENABLE_CLIP=false` (set `true` only on ≥2 GB RAM hosts with `requirements-clip.txt` installed)
- `PORT` (provided by Render; defaults to `8000`)

## Local Development

```bash
# Backend
cd backend && npm install && npm run dev   # :4000
npm test && npm run build

# Frontend
cd frontend && npm install && npm run dev  # :3000 (proxies /api and /uploads to :4000)
npm run build

# ML Service
cd ml-service && pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
pytest -v
```

## Troubleshooting

- **Backend build fails with `TS7016` / `TS2591`:** `backend/.npmrc` sets `include=dev` and `render.yaml` uses `npm install --include=dev && npm run build` so `@types/*` and `typescript` install even under `NODE_ENV=production`.
- **ML service OOM (>512 MB):** Keep `ENABLE_CLIP=false` on Render's free tier.
- **CORS error in browser:** Ensure `FRONTEND_URL` on `closetcraft-backend` matches your exact frontend origin with `https://`.
- **Uploaded images disappear after restart:** Expected on ephemeral free-tier disk storage until external object storage is configured.

## Security

- Never commit `.env`, API keys, database passwords, or JWT secrets.
- `FRONTEND_URL` CORS allowlist is enforced in production.
- Auth and classify endpoints are rate-limited; uploads validate MIME type (`JPG`/`PNG`/`WEBP`) and 10 MB max size.
