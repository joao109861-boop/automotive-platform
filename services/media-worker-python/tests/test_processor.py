"""Testes unitários do worker AutoStudio (validação, EXIF, placa e preservação do veículo)."""

from __future__ import annotations

import io

import pytest
from PIL import Image, ImageDraw

from worker.processor import (
    BrandingSpec,
    MediaValidationError,
    ShowroomSpec,
    compose_virtual_showroom,
    create_public_anonymized_original,
    validate_and_strip_exif,
)


def _build_synthetic_vehicle_png(*, with_exif: bool = False) -> bytes:
    """Cria imagem sintética (fundo claro uniforme, carro grafite com detalhe laranja e placa)."""
    img = Image.new("RGB", (320, 200), (232, 236, 240))
    draw = ImageDraw.Draw(img)
    # Carroceria grafite com detalhe (simula marca/risco real preservável)
    draw.rounded_rectangle([55, 70, 265, 160], radius=12, fill=(45, 52, 60))
    draw.rectangle([90, 50, 230, 82], fill=(70, 82, 96))
    # Defeito/risco explícito na porta — jamais pode ser removido
    draw.line([(125, 108), (155, 108)], fill=(210, 90, 45), width=4)
    # Placa branca na região padrão inferior central
    draw.rectangle([126, 138, 194, 152], fill=(248, 248, 248))

    buf = io.BytesIO()
    if with_exif:
        exif = Image.Exif()
        exif[0x010F] = "TestCameraMaker"
        exif[0x0110] = "GPS-Sensitive-Test"
        img.save(buf, format="JPEG", quality=92, exif=exif)
    else:
        img.save(buf, format="PNG")
    return buf.getvalue()


def test_validate_rejects_spoofed_bytes_and_strips_exif() -> None:
    with pytest.raises(MediaValidationError):
        validate_and_strip_exif(b"<html>not an image</html>")

    jpeg_with_exif = _build_synthetic_vehicle_png(with_exif=True)
    validated = validate_and_strip_exif(jpeg_with_exif)
    assert validated.mime_type == "image/jpeg"
    assert validated.exif_stripped is True
    assert validated.width_px == 320
    assert validated.height_px == 200

    with Image.open(io.BytesIO(validated.sanitized_bytes)) as clean:
        assert len(clean.getexif()) == 0


def test_showroom_anonymizes_plate_and_preserves_vehicle_pixels() -> None:
    raw_png = _build_synthetic_vehicle_png(with_exif=False)
    validated = validate_and_strip_exif(raw_png)

    template = ShowroomSpec(
        slug="neutral_studio",
        name_label="Estúdio Neutro",
        palette_top_hex="#20242A",
        palette_bottom_hex="#15181C",
        floor_hex="#101215",
        accent_hex="#FF6B00",
    )
    branding = BrandingSpec(
        brand_label="Vitrine Premium Demo",
        primary_color_hex="#1C1F23",
        accent_color_hex="#FF6B00",
    )

    result = compose_virtual_showroom(
        validated.sanitized_bytes,
        template,
        plate_detected=True,
        branding=branding,
    )
    assert result.is_virtual_environment is True
    assert result.plate_anonymized is True
    assert result.vehicle_preservation_score >= 9950

    with Image.open(io.BytesIO(result.output_bytes)) as out_img:
        # Pixel do risco preservado na carroceria (140, 108) mantém tom alaranjado real
        r, g, b = out_img.convert("RGB").getpixel((140, 108))
        assert r > 150 and b < 90
        # Região da placa foi ocultada (não permanece branca pura 248,248,248)
        pr, pg, pb = out_img.convert("RGB").getpixel((160, 147))
        assert (pr, pg, pb) != (248, 248, 248)

    public_orig = create_public_anonymized_original(
        validated.sanitized_bytes,
        plate_detected=True,
    )
    assert public_orig.is_virtual_environment is False
    assert public_orig.plate_anonymized is True
    assert public_orig.vehicle_preservation_score == 10000
