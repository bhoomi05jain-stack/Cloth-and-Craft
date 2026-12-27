FROM python:3.11-slim

ARG INSTALL_CLIP=false

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    ENABLE_CLIP=false

WORKDIR /app

COPY requirements.txt requirements-clip.txt ./
RUN if [ "$INSTALL_CLIP" = "true" ]; then \
      pip install --no-cache-dir -r requirements-clip.txt; \
    else \
      pip install --no-cache-dir -r requirements.txt; \
    fi

COPY . .

EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
