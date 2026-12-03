"""Standalone CLI to verify or atomically restore a SamSaku .samsaku.enc encrypted snapshot."""
import argparse
import getpass
import json
import os
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.auth import configured_owner  # noqa: E402
from app.core.db import SessionLocal  # noqa: E402
from app.services.backup_export import (  # noqa: E402
    RESTORE_CONFIRMATION_PHRASE,
    restore_owner_snapshot,
    verify_owner_snapshot,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verifikasi atau pulihkan arsip cadangan terenkripsi .samsaku.enc."
    )
    parser.add_argument("action", choices=("verify", "restore"))
    parser.add_argument("archive", type=Path, help="Path ke file .samsaku.enc")
    parser.add_argument(
        "--owner-id",
        default="",
        help="Override owner_id tujuan (default: OWNER_ID env / DEFAULT_OWNER_ID)",
    )
    parser.add_argument(
        "--passphrase-stdin",
        action="store_true",
        help="Baca passphrase dari stdin (untuk otomasi/pipa aman)",
    )
    parser.add_argument(
        "--yes",
        action="store_true",
        help=f'Konfirmasi non-interaktif setara mengetik "{RESTORE_CONFIRMATION_PHRASE}"',
    )
    args = parser.parse_args(argv)

    archive = args.archive.resolve()
    if not archive.is_file():
        parser.error(f"File tidak ditemukan: {archive}")
    blob = archive.read_bytes()

    phrase = (
        sys.stdin.readline().rstrip("\r\n")
        if args.passphrase_stdin
        else getpass.getpass("Passphrase arsip (.samsaku.enc): ")
    )
    if not phrase:
        parser.error("Passphrase wajib diisi.")

    summary = verify_owner_snapshot(blob, phrase)
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    if args.action == "verify":
        return 0

    if not os.getenv("DATABASE_URL"):
        parser.error("Setel environment variable DATABASE_URL sebelum menjalankan restore.")

    owner_id = args.owner_id.strip() or configured_owner()
    if args.yes:
        confirmation = RESTORE_CONFIRMATION_PHRASE
    else:
        confirmation = input(
            f'PERINGATAN: Data owner {owner_id} akan ditimpa total. Ketik "{RESTORE_CONFIRMATION_PHRASE}": '
        ).strip()

    with SessionLocal() as db:
        result = restore_owner_snapshot(db, owner_id, blob, phrase, confirmation)
    print(json.dumps(result, indent=2, ensure_ascii=False))
    print("Pemulihan snapshot selesai.")
    return 0


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.exit(f"Operasi gagal: {exc}")
