"""Pipeline determinístico de imagem (Pillow) compatível com Vercel e Worker separado."""

from __future__ import annotations

import hashlib
import io
from collections import deque
from dataclasses import dataclass
from typing import Literal, Protocol

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ALLOWED_MIME_BY_FORMAT: dict[str, str] = {
    "JPEG": "image/jpeg",
    "PNG": "image/png",
    "WEBP": "image/webp",
}

MIN_IMAGE_DIM = 160
MAX_IMAGE_DIM = 6000
MAX_UPLOAD_BYTES = 8 * 1024 * 1024


class MediaValidationError(ValueError):
    """Lançada quando o arquivo falha na validação de magic bytes, formato ou dimensões."""


@dataclass(frozen=True)
class ValidatedImage:
    mime_type: str
    output_format: Literal["JPEG", "PNG", "WEBP"]
    width_px: int
    height_px: int
    byte_size: int
    sha256_hash: str
    sanitized_bytes: bytes
    exif_stripped: bool


@dataclass(frozen=True)
class ShowroomSpec:
    slug: str
    name_label: str
    palette_top_hex: str
    palette_bottom_hex: str
    floor_hex: str
    accent_hex: str


@dataclass(frozen=True)
class BrandingSpec:
    brand_label: str
    primary_color_hex: str
    accent_color_hex: str


@dataclass(frozen=True)
class ProcessedShowroomResult:
    mime_type: str
    width_px: int
    height_px: int
    byte_size: int
    sha256_hash: str
    output_bytes: bytes
    vehicle_preservation_score: int
    plate_anonymized: bool
    is_virtual_environment: bool


class BackgroundSegmenter(Protocol):
    """Protocolo plugável para adaptar Rembg/OpenCV em worker dedicado fora da Vercel."""

    def extract_foreground_mask(self, image: Image.Image) -> Image.Image:
        """Retorna máscara L (0 = fundo removível, 255 = veículo preservado)."""


def _hex_to_rgb(
    hex_color: str, fallback: tuple[int, int, int] = (28, 31, 35)
) -> tuple[int, int, int]:
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) != 6:
        return fallback
    try:
        return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
    except ValueError:
        return fallback


def validate_and_strip_exif(
    raw_bytes: bytes,
    *,
    max_bytes: int = MAX_UPLOAD_BYTES,
) -> ValidatedImage:
    """Valida magic bytes via Pillow, limites de tamanho/dimensão e remove todo EXIF."""
    if not raw_bytes:
        raise MediaValidationError("Empty media payload.")
    if len(raw_bytes) > max_bytes:
        raise MediaValidationError(f"Media exceeds maximum limit of {max_bytes} bytes.")

    try:
        with Image.open(io.BytesIO(raw_bytes)) as opened:
            fmt = (opened.format or "").upper()
            if fmt not in ALLOWED_MIME_BY_FORMAT:
                raise MediaValidationError(f"Unsupported image format: {fmt or 'unknown'}.")
            opened.load()
            transposed = ImageOps.exif_transpose(opened)
            width_px, height_px = transposed.size
            if width_px < MIN_IMAGE_DIM or height_px < MIN_IMAGE_DIM:
                raise MediaValidationError(
                    f"Image dimensions too small ({width_px}x{height_px}); "
                    f"minimum is {MIN_IMAGE_DIM}x{MIN_IMAGE_DIM}."
                )
            if width_px > MAX_IMAGE_DIM or height_px > MAX_IMAGE_DIM:
                raise MediaValidationError(
                    f"Image dimensions exceed {MAX_IMAGE_DIM}x{MAX_IMAGE_DIM}."
                )

            buf = io.BytesIO()
            has_alpha = "A" in transposed.getbands()
            if fmt == "JPEG":
                clean = transposed.convert("RGB")
                clean.save(buf, format="JPEG", quality=92, optimize=True)
                out_fmt: Literal["JPEG", "PNG", "WEBP"] = "JPEG"
            elif fmt == "WEBP":
                clean = transposed.convert("RGBA") if has_alpha else transposed.convert("RGB")
                clean.save(buf, format="WEBP", quality=90)
                out_fmt = "WEBP"
            else:
                clean = transposed.convert("RGBA") if has_alpha else transposed.convert("RGB")
                clean.save(buf, format="PNG", optimize=True)
                out_fmt = "PNG"

            sanitized = buf.getvalue()
    except MediaValidationError:
        raise
    except Exception as exc:
        raise MediaValidationError("Invalid or corrupted image binary.") from exc

    return ValidatedImage(
        mime_type=ALLOWED_MIME_BY_FORMAT[out_fmt],
        output_format=out_fmt,
        width_px=width_px,
        height_px=height_px,
        byte_size=len(sanitized),
        sha256_hash=hashlib.sha256(sanitized).hexdigest(),
        sanitized_bytes=sanitized,
        exif_stripped=True,
    )


def resolve_plate_box(
    width_px: int,
    height_px: int,
    plate_bbox: tuple[float, float, float, float] | None,
) -> tuple[int, int, int, int]:
    """Resolve região retangular da placa (normalizada 0..1) em pixels."""
    if plate_bbox is None:
        nx1, ny1, nx2, ny2 = 0.38, 0.68, 0.62, 0.77
    else:
        nx1, ny1, nx2, ny2 = plate_bbox
    x1 = max(0, min(width_px - 20, int(round(nx1 * width_px))))
    y1 = max(0, min(height_px - 10, int(round(ny1 * height_px))))
    x2 = max(x1 + 20, min(width_px, int(round(nx2 * width_px))))
    y2 = max(y1 + 10, min(height_px, int(round(ny2 * height_px))))
    return (x1, y1, x2, y2)


def apply_platform_plate(
    image: Image.Image,
    plate_bbox: tuple[float, float, float, float] | None = None,
) -> tuple[Image.Image, tuple[int, int, int, int]]:
    """Oculta placa original inserindo placa publicitária digital sem alterar a carroceria."""
    canvas = image.convert("RGBA")
    width_px, height_px = canvas.size
    box = resolve_plate_box(width_px, height_px, plate_bbox)
    x1, y1, x2, y2 = box

    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle(
        [x1, y1, x2, y2],
        radius=4,
        fill=(18, 20, 22, 255),
        outline=(255, 107, 0, 255),
        width=2,
    )
    stripe_h = max(3, (y2 - y1) // 5)
    draw.rectangle([x1 + 2, y1 + 2, x2 - 2, y1 + stripe_h], fill=(255, 107, 0, 255))

    font = ImageFont.load_default()
    label = "AUTOPLATFORM"
    bbox = draw.textbbox((0, 0), label, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = x1 + max(2, ((x2 - x1) - tw) // 2)
    ty = y1 + stripe_h + max(1, ((y2 - y1 - stripe_h) - th) // 2)
    if tx + tw <= x2 and ty + th <= y2:
        draw.text((tx, ty), label, fill=(244, 245, 247, 255), font=font)

    return canvas, box


class BorderFloodSegmenter:
    """Segmentador determinístico que separa apenas o fundo conectado às bordas da imagem."""

    def __init__(self, tolerance: int = 38) -> None:
        self.tolerance = tolerance

    def extract_foreground_mask(self, image: Image.Image) -> Image.Image:
        orig_w, orig_h = image.size
        scale = min(1.0, 240.0 / max(orig_w, orig_h))
        work_w = max(48, int(round(orig_w * scale)))
        work_h = max(48, int(round(orig_h * scale)))
        rgb_work = image.convert("RGB").resize((work_w, work_h), Image.Resampling.BILINEAR)
        raw = rgb_work.tobytes()

        corners = [
            (0, 0),
            (work_w - 1, 0),
            (0, work_h - 1),
            (work_w - 1, work_h - 1),
        ]
        bg_samples = []
        for cx, cy in corners:
            idx = (cy * work_w + cx) * 3
            bg_samples.append((raw[idx], raw[idx + 1], raw[idx + 2]))

        avg_r = sum(c[0] for c in bg_samples) // len(bg_samples)
        avg_g = sum(c[1] for c in bg_samples) // len(bg_samples)
        avg_b = sum(c[2] for c in bg_samples) // len(bg_samples)
        tol_sq = self.tolerance * self.tolerance * 3

        is_bg = bytearray(work_w * work_h)
        queue: deque[int] = deque()

        def try_seed(x: int, y: int) -> None:
            pos = y * work_w + x
            if is_bg[pos]:
                return
            off = pos * 3
            dr = raw[off] - avg_r
            dg = raw[off + 1] - avg_g
            db = raw[off + 2] - avg_b
            if (dr * dr + dg * dg + db * db) <= tol_sq:
                is_bg[pos] = 1
                queue.append(pos)

        for x in range(work_w):
            try_seed(x, 0)
            try_seed(x, work_h - 1)
        for y in range(work_h):
            try_seed(0, y)
            try_seed(work_w - 1, y)

        while queue:
            cur = queue.popleft()
            cx = cur % work_w
            cy = cur // work_w
            for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                if 0 <= nx < work_w and 0 <= ny < work_h:
                    npos = ny * work_w + nx
                    if is_bg[npos]:
                        continue
                    off = npos * 3
                    cur_off = cur * 3
                    dr_bg = raw[off] - avg_r
                    dg_bg = raw[off + 1] - avg_g
                    db_bg = raw[off + 2] - avg_b
                    dr_n = raw[off] - raw[cur_off]
                    dg_n = raw[off + 1] - raw[cur_off + 1]
                    db_n = raw[off + 2] - raw[cur_off + 2]
                    if (dr_bg * dr_bg + dg_bg * dg_bg + db_bg * db_bg) <= tol_sq or (
                        dr_n * dr_n + dg_n * dg_n + db_n * db_n
                    ) <= (tol_sq // 2):
                        is_bg[npos] = 1
                        queue.append(npos)

        fg_bytes = bytes(0 if flag else 255 for flag in is_bg)
        fg_small = Image.frombytes("L", (work_w, work_h), fg_bytes)
        fg_dilated = fg_small.filter(ImageFilter.MaxFilter(3))
        return fg_dilated.resize((orig_w, orig_h), Image.Resampling.NEAREST)


def _render_backdrop(
    width_px: int,
    height_px: int,
    template: ShowroomSpec,
    branding: BrandingSpec | None,
) -> Image.Image:
    top_rgb = _hex_to_rgb(template.palette_top_hex, (32, 36, 42))
    bot_rgb = _hex_to_rgb(template.palette_bottom_hex, (20, 23, 27))
    floor_rgb = _hex_to_rgb(template.floor_hex, (16, 18, 21))
    accent_rgb = _hex_to_rgb(template.accent_hex, (255, 107, 0))

    canvas = Image.new("RGBA", (width_px, height_px))
    draw = ImageDraw.Draw(canvas)
    horizon_y = int(height_px * 0.62)

    for y in range(horizon_y):
        ratio = y / max(1, horizon_y - 1)
        r = int(top_rgb[0] + (bot_rgb[0] - top_rgb[0]) * ratio)
        g = int(top_rgb[1] + (bot_rgb[1] - top_rgb[1]) * ratio)
        b = int(top_rgb[2] + (bot_rgb[2] - top_rgb[2]) * ratio)
        draw.line([(0, y), (width_px, y)], fill=(r, g, b, 255))

    draw.rectangle([0, horizon_y, width_px, height_px], fill=(*floor_rgb, 255))
    draw.line([(0, horizon_y), (width_px, horizon_y)], fill=(*accent_rgb, 180), width=2)

    if branding and branding.brand_label.strip():
        brand_bg = _hex_to_rgb(branding.primary_color_hex, (28, 31, 35))
        brand_accent = _hex_to_rgb(branding.accent_color_hex, (255, 107, 0))
        panel_w = min(width_px - 32, max(140, width_px // 3))
        panel_h = 26
        px1 = 16
        py1 = 14
        draw.rounded_rectangle(
            [px1, py1, px1 + panel_w, py1 + panel_h],
            radius=4,
            fill=(*brand_bg, 235),
            outline=(*brand_accent, 255),
            width=1,
        )
        draw.text(
            (px1 + 10, py1 + 7),
            branding.brand_label.strip()[:28],
            fill=(244, 245, 247, 255),
            font=ImageFont.load_default(),
        )

    return canvas


def _compute_vehicle_preservation_score(
    original_rgba: Image.Image,
    composed_rgba: Image.Image,
    fg_mask: Image.Image,
    plate_box: tuple[int, int, int, int] | None,
) -> int:
    orig_bytes = original_rgba.tobytes()
    comp_bytes = composed_rgba.tobytes()
    mask_bytes = fg_mask.tobytes()
    w, h = original_rgba.size
    total_fg = 0
    preserved_fg = 0

    px1, py1, px2, py2 = plate_box if plate_box else (-1, -1, -1, -1)
    for idx in range(w * h):
        if mask_bytes[idx] < 200:
            continue
        x = idx % w
        y = idx // w
        if plate_box and px1 <= x <= px2 and py1 <= y <= py2:
            continue
        total_fg += 1
        off = idx * 4
        if (
            abs(orig_bytes[off] - comp_bytes[off]) <= 2
            and abs(orig_bytes[off + 1] - comp_bytes[off + 1]) <= 2
            and abs(orig_bytes[off + 2] - comp_bytes[off + 2]) <= 2
        ):
            preserved_fg += 1

    if total_fg == 0:
        return 10000
    return int(round((preserved_fg / total_fg) * 10000))


def compose_virtual_showroom(
    sanitized_bytes: bytes,
    template: ShowroomSpec,
    *,
    plate_detected: bool,
    plate_bbox: tuple[float, float, float, float] | None = None,
    branding: BrandingSpec | None = None,
    segmenter: BackgroundSegmenter | None = None,
) -> ProcessedShowroomResult:
    """Segmenta fundo preservando o veículo, compõe cenário e gera WEBP otimizado."""
    with Image.open(io.BytesIO(sanitized_bytes)) as opened:
        opened.load()
        base_rgba = opened.convert("RGBA")

    width_px, height_px = base_rgba.size
    active_segmenter = segmenter or BorderFloodSegmenter()
    fg_mask = active_segmenter.extract_foreground_mask(base_rgba)

    working_fg = base_rgba.copy()
    plate_box: tuple[int, int, int, int] | None = None
    if plate_detected:
        working_fg, plate_box = apply_platform_plate(working_fg, plate_bbox)

    backdrop = _render_backdrop(width_px, height_px, template, branding)

    shadow_layer = Image.new("RGBA", (width_px, height_px), (0, 0, 0, 0))
    shadow_draw = ImageDraw.Draw(shadow_layer)
    default_box = (
        int(width_px * 0.12),
        int(height_px * 0.25),
        int(width_px * 0.88),
        int(height_px * 0.82),
    )
    bbox = fg_mask.getbbox() or default_box
    sx1 = max(4, bbox[0] + int((bbox[2] - bbox[0]) * 0.06))
    sx2 = min(width_px - 4, bbox[2] - int((bbox[2] - bbox[0]) * 0.06))
    sy2 = min(height_px - 4, bbox[3] + 8)
    sy1 = max(0, sy2 - max(14, (bbox[3] - bbox[1]) // 8))
    shadow_draw.ellipse([sx1, sy1, sx2, sy2], fill=(0, 0, 0, 125))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=6))
    backdrop.alpha_composite(shadow_layer)

    composed = Image.composite(working_fg, backdrop, fg_mask)
    preservation_score = _compute_vehicle_preservation_score(
        base_rgba, composed, fg_mask, plate_box
    )

    badge_draw = ImageDraw.Draw(composed)
    font = ImageFont.load_default()
    badge_text = f"Ambiente virtual · {template.name_label[:20]}"
    tb = badge_draw.textbbox((0, 0), badge_text, font=font)
    bw = (tb[2] - tb[0]) + 14
    bh = (tb[3] - tb[1]) + 8
    bx1 = max(6, width_px - bw - 10)
    by1 = max(6, height_px - bh - 10)
    badge_draw.rounded_rectangle(
        [bx1, by1, bx1 + bw, by1 + bh],
        radius=4,
        fill=(18, 20, 22, 215),
        outline=(255, 107, 0, 220),
        width=1,
    )
    badge_draw.text((bx1 + 7, by1 + 4), badge_text, fill=(244, 245, 247, 255), font=font)

    out_buf = io.BytesIO()
    composed.convert("RGB").save(out_buf, format="WEBP", lossless=True, method=4)
    out_bytes = out_buf.getvalue()

    return ProcessedShowroomResult(
        mime_type="image/webp",
        width_px=width_px,
        height_px=height_px,
        byte_size=len(out_bytes),
        sha256_hash=hashlib.sha256(out_bytes).hexdigest(),
        output_bytes=out_bytes,
        vehicle_preservation_score=preservation_score,
        plate_anonymized=plate_detected,
        is_virtual_environment=True,
    )


def create_public_anonymized_original(
    sanitized_bytes: bytes,
    *,
    plate_detected: bool,
    plate_bbox: tuple[float, float, float, float] | None = None,
) -> ProcessedShowroomResult:
    """Gera versão pública da foto original com placa ocultada e EXIF removido (sem mudar fundo)."""
    with Image.open(io.BytesIO(sanitized_bytes)) as opened:
        opened.load()
        base_rgba = opened.convert("RGBA")

    width_px, height_px = base_rgba.size
    if plate_detected:
        out_img, _ = apply_platform_plate(base_rgba, plate_bbox)
    else:
        out_img = base_rgba

    out_buf = io.BytesIO()
    out_img.convert("RGB").save(out_buf, format="WEBP", lossless=True, method=4)
    out_bytes = out_buf.getvalue()

    return ProcessedShowroomResult(
        mime_type="image/webp",
        width_px=width_px,
        height_px=height_px,
        byte_size=len(out_bytes),
        sha256_hash=hashlib.sha256(out_bytes).hexdigest(),
        output_bytes=out_bytes,
        vehicle_preservation_score=10000,
        plate_anonymized=plate_detected,
        is_virtual_environment=False,
    )
