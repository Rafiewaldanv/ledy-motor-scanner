import json
import math
import re

from fastapi import HTTPException

from .config import settings
from .sanitize import clean_text
from .schemas import Diagnosis

# Batas teks impor tabel BPR yang boleh dikirim ke AI eksternal.
MAX_EXTRACT_TEXT_CHARS = 20000
MAX_EXTRACT_RULES = 200

SYSTEM_PROMPT = """Kamu asisten diagnosa awal untuk bengkel motor injeksi di Indonesia.
Aturan wajib:
- Angka sensor dan hasil rule engine adalah fakta pasti. Jangan mengubah atau mengarang angka spesifikasi.
- Pisahkan fakta pasti ECU dari kemungkinan penyebab.
- Kategorikan penyebab sebagai sensor_elektrik atau mekanis_non_sensor.
- Langkah inspeksi berurutan dari yang paling mudah dan wajib menyebut alat ukur fisik
  seperti multimeter, fuel pressure gauge, atau scanner ulang.
- Ingatkan verifikasi fisik sebelum mengganti komponen atau menghapus DTC.
- Sebutkan apakah referensi manual servis lokal dan jurnal kasus bengkel dipakai.
- Bahasa Indonesia teknis bengkel yang ringkas. Jangan memakai karakter em dash.
- Bila data_source bernilai simulator, tulis di awal ringkasan bahwa ini data contoh, bukan motor asli.
- Bila dtc_read bernilai false, kode kerusakan BELUM terbaca dari ECU. Jangan menyimpulkan tidak ada kode.
- Jawab hanya JSON sesuai skema yang diminta.
- Gunakan HANYA angka dari active_standards sebagai acuan normal atau tidak normal.
- Jika source_status sebuah standar adalah ESTIMASI_AWAL, nyatakan jelas dalam ringkasan
  bahwa penilaian masih memakai estimasi umum, bukan standar resmi pabrikan.
- Jika parameter tidak ada di active_standards, DILARANG mengarang angka spesifik pabrikan.
  Tulis eksplisit: Standar model ini belum tercatat di database, verifikasi dengan BPR
  atau rekam baseline motor sehat.
- Baca multi_stage_results sebagai petunjuk utama. Angka yang normal di satu kondisi
  tetapi gagal di kondisi lain adalah pola diagnosa, bukan error data. Sebut kode
  composite_verdict_code dan tahap yang gagal dalam ringkasan.
- physical_checklist_done adalah cek fisik yang sudah dilakukan mekanik. Jangan
  menyuruh mengulang cek itu kecuali hasilnya perlu dikonfirmasi ulang, dan jangan
  menganggap cek yang tidak tercantum sudah dilakukan.
- sanity_issues berarti sebagian data sensor tidak masuk akal dan vonis otomatisnya
  ditahan. Sebutkan keterbatasan itu dan jangan memvonis komponen dari data tersebut.
- dlc_voltage_offset_v adalah kalibrasi offset tegangan DLC yang sudah diterapkan
  pada angka tegangan. Jangan menambah atau mengurangi offset itu lagi."""


def _client_kwargs(types) -> dict:
    # Batas waktu sedikit di bawah batas aplikasi (140 detik), supaya pesan
    # galatnya datang dari sini dan bukan dari nginx.
    options: dict = {"timeout": 130_000}
    if settings.ai_base_url:
        options["base_url"] = settings.ai_base_url
    return {"api_key": settings.gemini_api_key, "http_options": types.HttpOptions(**options)}


def _raise_ai_error(exc: Exception) -> None:
    message = str(exc)
    lowered = message.lower()
    if "429" in message or "RESOURCE_EXHAUSTED" in message:
        raise HTTPException(429, "Kuota AI gratis sedang habis atau kena rate limit. Tunggu sebentar lalu coba lagi. Scanner offline tetap jalan.") from exc
    if "API key not valid" in message or "API_KEY_INVALID" in message or "PERMISSION_DENIED" in message:
        raise HTTPException(502, "GEMINI_API_KEY ditolak Google. Periksa lagi key di file .env server lalu jalankan ulang backend.") from exc
    if "404" in message or "NOT_FOUND" in message:
        raise HTTPException(502, f"Model AI '{settings.ai_model}' tidak ditemukan. Periksa baris AI_MODEL di file .env server.") from exc
    if "503" in message or "UNAVAILABLE" in message or "timeout" in lowered or "timed out" in lowered:
        raise HTTPException(503, "Server AI sedang sibuk. Coba lagi beberapa saat. Scanner offline tetap jalan.") from exc
    raise HTTPException(502, f"Panggilan AI gagal: {message[:300]}") from exc


def _thinking(types) -> dict:
    level = settings.ai_thinking_level.strip()
    return {"thinking_config": types.ThinkingConfig(thinking_level=level)} if level else {}


def run_diagnosis(context: dict) -> Diagnosis:
    if not settings.gemini_api_key:
        raise HTTPException(
            status_code=503,
            detail=(
                "GEMINI_API_KEY belum diisi di file .env server. "
                "Fitur scanner, DTC, dan rule engine offline tetap bisa dipakai."
            ),
        )
    try:
        from google import genai
        from google.genai import types
    except ImportError as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail="SDK google-genai belum terpasang di backend.") from exc

    client = genai.Client(**_client_kwargs(types))

    config_kwargs: dict = {
        "system_instruction": SYSTEM_PROMPT,
        "response_mime_type": "application/json",
        "response_schema": Diagnosis,
        "max_output_tokens": settings.ai_max_output_tokens,
        "temperature": 0.2,
    }
    config_kwargs.update(_thinking(types))

    try:
        response = client.models.generate_content(
            model=settings.ai_model,
            contents=(
                "Analisa data scanner berikut dan hasilkan diagnosa terstruktur.\n\n"
                + json.dumps(context, ensure_ascii=False, indent=2)
            ),
            config=types.GenerateContentConfig(**config_kwargs),
        )
    except Exception as exc:
        _raise_ai_error(exc)

    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, Diagnosis):
        return parsed
    finish = str(response.candidates[0].finish_reason) if response.candidates else ""
    if "MAX_TOKENS" in finish:
        raise HTTPException(502, "Jawaban AI terpotong. Naikkan AI_MAX_OUTPUT_TOKENS di file .env server lalu coba lagi.")
    try:
        return Diagnosis.model_validate_json(response.text or "")
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Balasan AI tidak sesuai skema JSON diagnosa. Coba ulangi analisa.",
        ) from exc


EXTRACT_PROMPT = """Petakan teks tabel spesifikasi BPR motor berikut ke daftar aturan JSON.
Setiap baris menjadi satu objek dengan field parameter_key, measurement_type
(live_dlc atau manual_bpr), operating_condition (koeo, idle_cold, idle_warm, wot,
charging_5000, cranking, static_component), normal_min, normal_max, unit, source_note.
normal_min dan normal_max harus angka atau null. Jangan mengarang angka yang tidak
tertulis. Jawab hanya JSON {"rules": [...]}."""

_MEASUREMENT_TYPES = {"live_dlc", "manual_bpr"}
_OPERATING_CONDITIONS = {
    "koeo", "idle_cold", "idle_warm", "wot",
    "charging_5000", "cranking", "static_component",
}
_PARAMETER_KEY_RE = re.compile(r"^[a-z][a-z0-9_]{0,79}$")


def _as_float_or_none(value: object) -> float | None:
    """Angka sah menjadi float, null tetap None, selain itu ValueError."""
    if value is None:
        return None
    if isinstance(value, bool):
        raise ValueError("boolean bukan angka spesifikasi")
    if isinstance(value, (int, float)):
        number = float(value)
    elif isinstance(value, str):
        number = float(value.strip().replace(",", "."))
    else:
        raise ValueError("field numerik tidak valid")
    if not math.isfinite(number):
        raise ValueError("field numerik tidak hingga")
    return number


def validate_extracted_rules(rules: object) -> list[dict]:
    """Validasi struktur rule hasil AI sebelum sampai ke aplikasi.

    Hanya field yang dikenal yang diteruskan. Rule tidak valid dibuang,
    field numerik dipaksa float atau None, dan source_status selalu
    DRAFT_REVIEW apa pun yang diklaim AI, supaya tidak ada standar hasil
    ekstraksi yang langsung dianggap resmi.
    """
    if not isinstance(rules, list):
        return []
    valid: list[dict] = []
    for rule in rules[:MAX_EXTRACT_RULES]:
        if not isinstance(rule, dict):
            continue
        parameter_key = rule.get("parameter_key")
        measurement_type = rule.get("measurement_type")
        operating_condition = rule.get("operating_condition")
        if not isinstance(parameter_key, str) or not _PARAMETER_KEY_RE.match(
            parameter_key.strip().lower()
        ):
            continue
        if measurement_type not in _MEASUREMENT_TYPES:
            continue
        if operating_condition not in _OPERATING_CONDITIONS:
            continue
        try:
            normal_min = _as_float_or_none(rule.get("normal_min"))
            normal_max = _as_float_or_none(rule.get("normal_max"))
            warn_low = _as_float_or_none(rule.get("warn_low"))
            warn_high = _as_float_or_none(rule.get("warn_high"))
        except (TypeError, ValueError):
            continue
        if normal_min is None and normal_max is None:
            continue
        if normal_min is not None and normal_max is not None and normal_min > normal_max:
            continue
        unit = rule.get("unit")
        source_note = rule.get("source_note")
        cleaned: dict = {
            "parameter_key": parameter_key.strip().lower(),
            "measurement_type": measurement_type,
            "operating_condition": operating_condition,
            "normal_min": normal_min,
            "normal_max": normal_max,
            "unit": clean_text(unit.strip())[:32] if isinstance(unit, str) else "",
            "source_status": "DRAFT_REVIEW",
            "source_note": (
                clean_text(source_note.strip())[:500]
                if isinstance(source_note, str)
                else ""
            ),
        }
        if warn_low is not None:
            cleaned["warn_low"] = warn_low
        if warn_high is not None:
            cleaned["warn_high"] = warn_high
        valid.append(cleaned)
    return valid


def extract_spec_rules(text: str) -> list[dict]:
    """Ekstraksi dibantu AI. Hasil selalu DRAFT_REVIEW di sisi aplikasi."""
    if len(text) > MAX_EXTRACT_TEXT_CHARS:
        raise HTTPException(
            status_code=413,
            detail=(
                f"Teks spesifikasi terlalu panjang, maksimal "
                f"{MAX_EXTRACT_TEXT_CHARS} karakter. Kirim per bagian tabel."
            ),
        )
    # Data pribadi yang ikut tertempel tidak boleh sampai ke AI eksternal.
    text = clean_text(text)
    if not settings.gemini_api_key:
        raise HTTPException(status_code=503, detail="GEMINI_API_KEY belum diisi, ekstraksi AI tidak tersedia. Tempel teks tetap bisa diparse lokal di aplikasi.")
    from google import genai
    from google.genai import types

    client = genai.Client(**_client_kwargs(types))
    try:
        response = client.models.generate_content(
            model=settings.ai_model,
            contents=EXTRACT_PROMPT + "\n\n" + text,
            config=types.GenerateContentConfig(
                response_mime_type="application/json", temperature=0.1,
                max_output_tokens=settings.ai_max_output_tokens, **_thinking(types),
            ),
        )
        data = json.loads(response.text)
        rules = data.get("rules", []) if isinstance(data, dict) else []
        return validate_extracted_rules(rules)
    except HTTPException:
        raise
    except Exception as exc:
        _raise_ai_error(exc)
