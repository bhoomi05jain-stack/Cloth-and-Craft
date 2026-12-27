"""Lazy singleton CLIP ViT-B/32 service with strict memory safety.

By default ``ENABLE_CLIP`` is ``false`` so the service boots instantly and stays
well under Render's 512 MB RAM ceiling. On hosts with >=2 GB RAM, set
``ENABLE_CLIP=true`` (and install ``requirements-clip.txt``) to load CLIP lazily
on the first inference request.
"""
from __future__ import annotations

import math
import os
import threading
from typing import List, Optional

CLIP_CHECKPOINT = "openai/clip-vit-base-patch32"


def _is_truthy(value: Optional[str]) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "on"}


class CLIPEmbeddingService:
    """Thread-safe lazy CLIP ViT-B/32 wrapper with deterministic fallback."""

    def __init__(self, enabled: Optional[bool] = None):
        self.model_name = CLIP_CHECKPOINT
        self.enabled = _is_truthy(os.getenv("ENABLE_CLIP", "false")) if enabled is None else bool(enabled)
        self.is_loaded = False
        self.load_attempted = False
        self.load_error: Optional[str] = None
        self.torch_version: Optional[str] = None
        self.device = "cpu"
        self._model = None
        self._processor = None
        self._lock = threading.Lock()

    def ensure_loaded(self) -> bool:
        """Lazily load CLIP exactly once when enabled. Never called during startup."""
        if self.is_loaded:
            return True
        if not self.enabled:
            self.load_error = (
                "CLIP is disabled (ENABLE_CLIP=false) to stay within the 512 MB RAM budget."
            )
            return False

        with self._lock:
            if self.is_loaded:
                return True
            if self.load_attempted:
                return False

            self.load_attempted = True
            try:
                import torch

                self.torch_version = torch.__version__
                self.device = "cpu"
                from transformers import CLIPModel, CLIPProcessor

                self._processor = CLIPProcessor.from_pretrained(self.model_name)
                self._model = CLIPModel.from_pretrained(self.model_name)
                self._model.eval()
                self.is_loaded = True
                self.load_error = None
                return True
            except MemoryError:
                self._model = None
                self._processor = None
                self.is_loaded = False
                self.load_error = "Insufficient memory to load CLIP ViT-B/32."
                return False
            except ImportError as exc:
                self.load_error = f"Optional CLIP dependencies not installed ({exc.name})."
                return False
            except OSError as exc:
                self.load_error = f"Model download/load failed: {exc}"
                return False
            except Exception as exc:
                self._model = None
                self._processor = None
                self.is_loaded = False
                self.load_error = f"CLIP initialization failed: {type(exc).__name__}"
                return False

    def get_embedding(self, text_or_tags: str) -> List[float]:
        if self.enabled and not self.is_loaded and not self.load_attempted:
            self.ensure_loaded()
        if self.is_loaded and self._model is not None and self._processor is not None:
            try:
                import torch

                inputs = self._processor(text=[text_or_tags], return_tensors="pt", padding=True)
                with torch.no_grad():
                    feats = self._model.get_text_features(**inputs)[0]
                    feats = feats / feats.norm()
                    return [round(float(x), 5) for x in feats.tolist()]
            except Exception:
                pass
        return self._fallback_embedding(text_or_tags)

    def _fallback_embedding(self, text_or_tags: str) -> List[float]:
        vector = []
        seed = sum(ord(c) for c in text_or_tags) or 1
        for i in range(512):
            val = math.sin(seed * (i + 1) * 0.1337) * math.cos((seed + i) * 0.042)
            vector.append(val)
        norm = math.sqrt(sum(x * x for x in vector)) or 1.0
        return [round(x / norm, 5) for x in vector]

    def cosine_similarity(self, v1: List[float], v2: List[float]) -> float:
        if not v1 or not v2 or len(v1) != len(v2):
            return 0.5
        dot = sum(a * b for a, b in zip(v1, v2))
        return max(0.0, min(1.0, (dot + 1.0) / 2.0))


_singleton_lock = threading.Lock()
_clip_singleton: Optional[CLIPEmbeddingService] = None


def get_clip_service() -> CLIPEmbeddingService:
    """Return a single shared CLIPEmbeddingService instance across the process."""
    global _clip_singleton
    if _clip_singleton is None:
        with _singleton_lock:
            if _clip_singleton is None:
                _clip_singleton = CLIPEmbeddingService()
    return _clip_singleton
