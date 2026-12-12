"""Entrypoint CLI e funções públicas do worker AutoStudio (Etapa 05).

Executa fora da Vercel (worker local no desenvolvimento ou container dedicado futuro),
processando imagens com remoção de EXIF, placa publicitária e showroom virtual.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from worker.processor import (
    BrandingSpec,
    ShowroomSpec,
    compose_virtual_showroom,
    validate_and_strip_exif,
)


def worker_status() -> dict[str, str]:
    return {
        "service": "media-worker-python",
        "status": "operational-local-pillow",
        "stage": "etapa-05",
        "segmenter_adapter": "border-flood-deterministic-v1",
    }


def process_file_to_showroom(
    input_path: Path,
    output_path: Path,
    *,
    template: ShowroomSpec,
    plate_detected: bool = True,
    branding: BrandingSpec | None = None,
) -> dict[str, str | int | bool]:
    raw = input_path.read_bytes()
    validated = validate_and_strip_exif(raw)
    result = compose_virtual_showroom(
        validated.sanitized_bytes,
        template,
        plate_detected=plate_detected,
        branding=branding,
    )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(result.output_bytes)
    return {
        "mime_type": result.mime_type,
        "byte_size": result.byte_size,
        "vehicle_preservation_score": result.vehicle_preservation_score,
        "plate_anonymized": result.plate_anonymized,
        "is_virtual_environment": result.is_virtual_environment,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="AutoStudio decoupled Python media worker")
    parser.add_argument("--status", action="store_true", help="Print worker JSON status")
    args = parser.parse_args()
    if args.status:
        print(json.dumps(worker_status(), ensure_ascii=False))
        return
    print(json.dumps(worker_status(), ensure_ascii=False))


if __name__ == "__main__":
    main()
