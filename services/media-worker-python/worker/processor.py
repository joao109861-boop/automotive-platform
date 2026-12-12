"""Re-exporta o motor compartilhado de `app.modules.autostudio.pipeline` para o worker."""

from __future__ import annotations

import sys
from pathlib import Path

MONOREPO_ROOT = Path(__file__).resolve().parents[3]
API_DIR = MONOREPO_ROOT / "apps" / "api"
if API_DIR.exists() and str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.modules.autostudio.pipeline import (  # noqa: E402, F401
    ALLOWED_MIME_BY_FORMAT,
    MAX_IMAGE_DIM,
    MAX_UPLOAD_BYTES,
    MIN_IMAGE_DIM,
    BackgroundSegmenter,
    BorderFloodSegmenter,
    BrandingSpec,
    MediaValidationError,
    ProcessedShowroomResult,
    ShowroomSpec,
    ValidatedImage,
    apply_platform_plate,
    compose_virtual_showroom,
    create_public_anonymized_original,
    resolve_plate_box,
    validate_and_strip_exif,
)
