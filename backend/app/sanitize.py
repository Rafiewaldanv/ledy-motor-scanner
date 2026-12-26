"""Sanitasi privasi sebelum payload dikirim ke API AI eksternal.

Dua lapis: buang kunci data pribadi di semua tingkat JSON, lalu samarkan pola
nomor HP, email, dan plat nomor Indonesia di dalam teks bebas.
"""

import re
from typing import Any

BLOCKED_KEYS = {
    "customer_name", "customername", "nama_pelanggan", "nama", "name",
    "phone", "phone_number", "nomor_hp", "no_hp", "whatsapp", "telepon",
    "address", "alamat", "plate", "plate_number", "plat_nomor", "nopol",
    "email", "nik", "ktp",
}

PHONE_RE = re.compile(r"(?:\+62|62|0)[\s.-]?8(?:[\s.-]?\d){7,12}")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
# Kode wilayah plat Indonesia. Tanpa daftar ini istilah teknis seperti "O2 V",
# "TP 5 V", dan nama motor CB150R ikut tersaring dan merusak data untuk AI.
_REGIONS = (
    "A|AA|AB|AD|AE|AG|B|BA|BB|BD|BE|BG|BH|BK|BL|BM|BN|BP|D|DA|DB|DC|DD|DE|DG|DH|DK|DL|DM|DN|"
    "DP|DR|DS|DT|DW|E|EA|EB|ED|F|G|H|K|KB|KH|KT|KU|L|M|N|P|PA|PB|PG|PS|PT|PY|R|S|T|W|Z"
)
PLATE_RE = re.compile(rf"\b(?:{_REGIONS})[\s.-]?\d{{1,4}}[\s.-]?([A-Z]{{1,3}})\b", re.IGNORECASE)
_UNITS = {
    "V", "A", "C", "W", "MV", "KV", "MA", "AH", "MS", "S", "MM", "CM", "M", "KM", "CC", "KPA", "PSI",
    "BAR", "RPM", "OHM", "DEG", "HZ", "NM", "KG", "ML", "X",
}


def _plate_sub(match: re.Match[str]) -> str:
    token, suffix = match.group(0), match.group(1).upper()
    if suffix in _UNITS:
        return token
    # Tulisan huruf kecil hanya dianggap plat bila bentuknya jelas (b 1234 abc),
    # supaya kalimat seperti "s 10 kali" tidak tersaring.
    if not token.isupper() and (len(re.findall(r"\d", token)) < 3 or len(suffix) < 2):
        return token
    return "[plat nomor disaring]"


def _clean_text(text: str) -> str:
    text = EMAIL_RE.sub("[email disaring]", text)
    text = PHONE_RE.sub("[nomor HP disaring]", text)
    return PLATE_RE.sub(_plate_sub, text)


def clean_text(text: str) -> str:
    """Versi publik _clean_text untuk teks bebas, misalnya impor tabel BPR."""
    return _clean_text(text)


def sanitize_payload(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            key: sanitize_payload(item)
            for key, item in value.items()
            if key.lower().replace("-", "_") not in BLOCKED_KEYS
        }
    if isinstance(value, list):
        return [sanitize_payload(item) for item in value]
    if isinstance(value, str):
        return _clean_text(value)
    return value
