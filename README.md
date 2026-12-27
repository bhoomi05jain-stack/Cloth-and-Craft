# Closet Craft

> **Your Wardrobe. Your Style. Your Outfit.**

Closet Craft is an AI-assisted digital wardrobe and outfit planning application. Upload garment photos, classify clothing from image content, organize clean and laundry items, track calendar conflicts, and generate outfit combinations from your available wardrobe.

## Repository

- GitHub: https://github.com/gargidev/ClosetCraft
- [Deployment and ML training guide](docs/DEPLOYMENT.md)
- [Garment dataset and training instructions](ml-service/data/README.md)

## Features

- **Authentication & Profile:** Register, log in (JWT + `httpOnly` cookie), manage Style DNA preferences.
- **Digital Wardrobe (`My closet`):** Add, search, filter by category, preview, update availability status, and delete garments.
- **Image Upload & AI Classification:** Multipart upload (`/api/garments/upload`), camera capture, and pixel-based classification proxy (`/api/classify`) backed by FastAPI + CLIP ViT-B/32.
- **Laundry Tracker (`Smart wash shield`):** Mark items as `CLEAN`, `IN_LAUNDRY`, `DRYING`, `WORN`, `READY_TO_WEAR`, or `DAMAGED`. Unavailable items are automatically excluded from outfit generation and flagged in planner conflicts.
- **Mood Studio (`Generate`):** Generate ranked outfit combinations filtered by mood, occasion, and preferred color; swap individual slots; save looks to Style Vault.
- **Daily Stylist:** Automatic daily outfit recommendation with refresh and one-click planner scheduling.
- **Outfit Planner:** Schedule events with outfits and automatically detect laundry conflicts.
- **Style Vault & Accessories:** Saved favorite outfits and color-harmonized accessory suggestions.

## Architecture & Tech Stack

- **Frontend (`/frontend`):** React 18, TypeScript, Vite, Tailwind CSS, React Router v6, TanStack Query.
- **Backend (`/backend`):** Node.js, Express, TypeScript, Zod validation, Multer file uploads, Swagger UI (`/api/docs`), Vitest + Supertest integration tests.
- **ML Service (`/ml-service`):** FastAPI, PyTorch, Hugging Face Transformers (CLIP ViT-B/32 zero-shot image/text classification), Pillow, outfit recommendation engine, Pytest.
- **Persistence:** Runtime routes use a unified in-memory `MemoryStore` (`backend/src/lib/store.ts`) for fast zero-config local dev and testing. PostgreSQL + Prisma schema (`backend/prisma/schema.prisma`) is included for durable production migration.
- **Deployment:** Render Blueprint (`render.yaml`) and Docker Compose (`docker-compose.yml`).

### Garment Classification

The ML service exposes `POST /classify-garment` and classifies decoded image pixels (JPG/PNG/WEBP, max 10 MB), not filenames. It returns category, subcategory, color estimate, confidence, candidate labels, and a review flag. If the ML service is unreachable, the backend responds with `needs_manual: true` so users can confirm attributes manually without blocking uploads.

**Honest ML Status:** Default classification uses CLIP ViT-B/32 zero-shot similarity when the checkpoint is loaded. No supervised fine-tuned weights are committed yet; use `ml-service/train_classifier.py` with a properly licensed dataset to train a custom head.

## Key API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Backend health check |
| `GET` | `/api/docs` | Interactive OpenAPI/Swagger docs |
| `GET` | `/api/stats` | Wardrobe, laundry, and saved outfit counts |
| `POST` | `/api/auth/register` | Register a new user |
| `POST` | `/api/auth/login` | Log in (returns JWT and sets `httpOnly` cookie) |
| `GET` | `/api/auth/me` | Current user profile |
| `GET/PUT/PATCH` | `/api/profile` | View or update Style DNA preferences |
| `GET/POST` | `/api/garments` | List/filter or create garments |
| `GET/PATCH/PUT/DELETE` | `/api/garments/:id` | Read, update, or delete a garment |
| `POST` | `/api/garments/upload` | Upload a garment image (`multipart/form-data`, field `image`) |
| `POST` | `/api/garments/:id/analyze-image` | Analyze garment photo via ML service |
| `POST` | `/api/classify` | Classify an uploaded or base64 image via ML service |
| `GET` | `/api/laundry` | List garments and laundry summary |
| `PATCH` | `/api/laundry/:id` | Transition garment laundry status and refresh planner conflicts |
| `GET/POST` | `/api/outfits` / `/api/outfits/generate` | List or generate outfits from available garments only |
| `POST` | `/api/outfits/:id/favorite` | Toggle favorite status |
| `POST` | `/api/outfits/:id/regenerate-item` | Swap one slot in an outfit |
| `GET/POST` | `/api/daily-outfit` / `/api/daily-outfit/refresh` | Fetch or refresh today's look |
| `GET/POST/DELETE` | `/api/planner` | List, create, or delete events with laundry conflict checks |
| `GET/POST/DELETE` | `/api/favorites` | Manage saved Style Vault outfits |
| `GET/POST` | `/api/accessories` | Manage wardrobe accessories and suggestions |

## Environment Variables

### Backend (`backend`)
- `PORT` — API port (default `4000`)
- `NODE_ENV` — `development` | `production` | `test`
- `JWT_SECRET` — strong random secret for signing auth tokens
- `FRONTEND_URL` — allowed frontend origin(s), comma-separated
- `ML_SERVICE_URL` — base URL of the FastAPI ML service (e.g. `http://localhost:8000`)
- `UPLOAD_DIR` — directory for uploaded images (default `uploads`)
- `DATABASE_URL` — PostgreSQL connection string (when enabling Prisma persistence)

### Frontend (`frontend`)
- `VITE_API_URL` — deployed backend base URL (leave empty in local dev to use the Vite proxy)

## Run Locally

### Backend
```bash
cd backend
npm install
npm run dev      # http://localhost:4000
npm test         # Run Vitest integration tests
npm run build    # TypeScript compile to dist/
```

### Frontend
```bash
cd frontend
npm install
npm run dev      # http://localhost:3000 (proxies /api and /uploads to :4000)
npm run build    # TypeScript check + Vite production bundle
```

### ML Service
```bash
cd ml-service
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
pytest -v
```

### Docker Compose
```bash
cp .env.example .env
docker compose up --build
```

## Deploy on Render

A Render Blueprint is included at [`render.yaml`](render.yaml) defining all three services:
1. **closetcraft-backend** (Node.js Web Service, rootDir `backend`, health check `/api/health`)
2. **closetcraft-frontend** (Static Site, rootDir `frontend`, publishes `dist`, SPA rewrite enabled)
3. **closetcraft-ml** (Docker Web Service, rootDir `ml-service`, health check `/health`)

### Steps to Deploy
1. Sign in to [Render](https://render.com) and click **New → Blueprint**.
2. Connect your GitHub repository: `https://github.com/gargidev/ClosetCraft`.
3. Render automatically reads `render.yaml` and creates the services (generating `JWT_SECRET` automatically).
4. After the first deploy, set the cross-service environment variables in the Render dashboard:
   - On `closetcraft-frontend`: `VITE_API_URL` = URL of `closetcraft-backend` (then trigger a manual redeploy so Vite bakes it in).
   - On `closetcraft-backend`: `FRONTEND_URL` = URL of `closetcraft-frontend`, and `ML_SERVICE_URL` = URL of `closetcraft-ml`.
5. Verify health checks:
   - `<backend-url>/api/health`
   - `<ml-url>/health`

## Free Frontend Preview (Vercel)

For a zero-billing frontend preview only, see [`vercel.json`](vercel.json) and [the zero-billing deployment guide](docs/FREE_DEPLOYMENT.md).

## Deployment Status

**Live deployment URL pending hosting-provider authorization.** Push and build are ready; connect `gargidev/ClosetCraft` in Render using `render.yaml` to obtain the public URL. No placeholder URL is listed here.

## Security

- Never commit `.env`, database passwords, API keys, JWT secrets, or dataset credentials.
- Use a unique production `JWT_SECRET`.
- Scope all wardrobe, outfit, laundry, and planner records to the authenticated user.
