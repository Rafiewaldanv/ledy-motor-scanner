import logging
import math
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Body, Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine, delete, select, text
from sqlalchemy.orm import Session, sessionmaker

from .ai import MAX_EXTRACT_TEXT_CHARS, extract_spec_rules, run_diagnosis
from .config import settings
from .models import Base, JournalCase, ManualSpec, hash_embedding
from .sanitize import clean_text, sanitize_payload
from .schemas import DiagnoseRequest, DiagnoseResponse, SyncRequest

logger = logging.getLogger("uvicorn.error")

engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

SEED_SPECS = [
    {
        "profile_id": "honda-beat-k81",
        "motor_model": "Honda BeAT eSP K81",
        "thresholds": {
            "batteryOffMin": 12.4, "batteryOffMax": 12.8, "batteryOnMin": 13.5,
            "batteryOnMax": 14.8, "tpsClosedVoltMin": 0.4, "tpsClosedVoltMax": 0.6,
            "tpsOpenVoltMin": 4.2, "ectWarn": 105, "ectDanger": 115,
            "o2LeanMax": 0.2, "o2RichMin": 0.8, "mapIdleMin": 25, "mapIdleMax": 45,
            "injectorIdleMin": 1.8, "injectorIdleMax": 3.2,
            "fuelPressureKpa": "294 kPa (sekitar 2,94 bar)",
        },
        "notes": "Nilai awal rule engine, cocokkan dengan service manual unit.",
    },
    {
        "profile_id": "honda-vario125-k60",
        "motor_model": "Honda Vario 125 eSP K60",
        "thresholds": {
            "batteryOffMin": 12.4, "batteryOffMax": 12.8, "batteryOnMin": 13.5,
            "batteryOnMax": 14.8, "tpsClosedVoltMin": 0.4, "tpsClosedVoltMax": 0.6,
            "tpsOpenVoltMin": 4.2, "ectWarn": 100, "ectDanger": 110,
            "o2LeanMax": 0.2, "o2RichMin": 0.8, "mapIdleMin": 25, "mapIdleMax": 45,
            "injectorIdleMin": 1.8, "injectorIdleMax": 3.4,
            "fuelPressureKpa": "294 kPa (sekitar 2,94 bar)",
        },
        "notes": "Nilai awal rule engine, cocokkan dengan service manual unit.",
    },
    {
        # Profil pembanding antar motor, selaras
        # frontend/src/data/profiles/honda-revo-fi-2017.json.
        "profile_id": "honda-revo-fi-2017",
        "motor_model": "Honda Revo FI 2017",
        "thresholds": {
            "batteryOffMin": 12.4, "batteryOffMax": 12.8, "batteryOnMin": 13.5,
            "batteryOnMax": 14.8, "tpsClosedVoltMin": 0.4, "tpsClosedVoltMax": 0.6,
            "tpsOpenVoltMin": 4.2, "ectWarn": 105, "ectDanger": 115,
            "o2LeanMax": 0.2, "o2RichMin": 0.8, "mapIdleMin": 25, "mapIdleMax": 45,
            "injectorIdleMin": 1.8, "injectorIdleMax": 3.2,
            "idleRpmMin": 1300, "idleRpmMax": 1500,
            "fuelPressureKpa": "263-316 kPa",
            "fuelPressureMinKpa": 263, "fuelPressureMaxKpa": 316,
            "fuelFlowMinCm3Per10s": 82,
            "eotOhm20cMin": 2.5, "eotOhm20cMax": 2.8,
            "spec_rules": [
                {"parameter_key": "rpm", "measurement_type": "live_dlc",
                 "operating_condition": "idle_warm", "normal_min": 1300,
                 "normal_max": 1500, "unit": "rpm", "source_status": "RESMI_BPR",
                 "source_note": "BPR Honda Revo FI 2017, putaran langsam."},
                {"parameter_key": "fuel_pressure_kpa", "measurement_type": "manual_bpr",
                 "operating_condition": "idle_warm", "normal_min": 263,
                 "normal_max": 316, "unit": "kPa", "source_status": "RESMI_BPR",
                 "source_note": "BPR Revo FI 2017."},
                {"parameter_key": "fuel_flow_cm3_10s", "measurement_type": "manual_bpr",
                 "operating_condition": "static_component", "normal_min": 82,
                 "normal_max": None, "unit": "cm3/10s", "source_status": "RESMI_BPR",
                 "source_note": "BPR Revo FI 2017, min 82 cm3/10 detik."},
                {"parameter_key": "eot_ohm_20c", "measurement_type": "manual_bpr",
                 "operating_condition": "static_component", "normal_min": 2.5,
                 "normal_max": 2.8, "unit": "kOhm", "source_status": "RESMI_BPR",
                 "source_note": "BPR Revo FI 2017 pada 20 C."},
                {"parameter_key": "tps_volt", "measurement_type": "live_dlc",
                 "operating_condition": "koeo", "normal_min": 0.4,
                 "normal_max": 0.5, "unit": "V", "source_status": "ESTIMASI_AWAL",
                 "source_note": "Rujukan umum Honda, gas tertutup. Verifikasi BPR unit terkait."},
                {"parameter_key": "battery_v", "measurement_type": "live_dlc",
                 "operating_condition": "charging_5000", "normal_min": 14.0,
                 "normal_max": 15.0, "unit": "V", "source_status": "ESTIMASI_AWAL",
                 "source_note": "Kisaran umum Honda, batas atas pemeriksaan umum di bawah 15,5 V.",
                 "warn_high": 15.5},
                {"parameter_key": "battery_v", "measurement_type": "live_dlc",
                 "operating_condition": "cranking", "normal_min": 9.6,
                 "normal_max": 13.0, "unit": "V", "source_status": "ESTIMASI_AWAL",
                 "source_note": "Batas cranking drop umum bengkel, verifikasi per model."},
            ],
        },
        "notes": (
            "Profil pembanding standar antar motor. Idle resmi 1300-1500 rpm, "
            "tekanan fuel pump 263-316 kPa, aliran min 82 cm3/10 detik, "
            "EOT 2,5-2,8 kOhm pada 20 C. TPS, charging, dan cranking masih "
            "ESTIMASI_AWAL, bukan standar resmi pabrikan."
        ),
    },
]

def init_db() -> str:
    try:
        with engine.begin() as conn:
            if engine.dialect.name == "postgresql":
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        Base.metadata.create_all(engine)
        if engine.dialect.name == "postgresql":
            # create_all tidak menambah kolom ke tabel lama, jadi database dari
            # versi sebelumnya dilengkapi di sini tanpa menyentuh isinya.
            with engine.begin() as conn:
                conn.execute(text(
                    "ALTER TABLE journal_cases ADD COLUMN IF NOT EXISTS checklist JSON"
                ))
                conn.execute(text(
                    "ALTER TABLE journal_cases ADD COLUMN IF NOT EXISTS updated_at "
                    "TIMESTAMPTZ NOT NULL DEFAULT to_timestamp(0)"
                ))
        with SessionLocal() as db:
            existing_profiles = set(db.scalars(select(ManualSpec.profile_id)))
            for item in SEED_SPECS:
                if item["profile_id"] in existing_profiles:
                    continue
                spec = ManualSpec(**item)
                spec.refresh_embedding()
                db.add(spec)
            # Versi lama mengisi kasus contoh berstatus terverifikasi, dan AI
            # membacanya sebagai pengalaman nyata bengkel. Contoh itu dibuang.
            db.execute(delete(JournalCase).where(JournalCase.client_id.like("seed-%")))
            db.commit()
        return "ok"
    except Exception:
        logger.exception("Database belum siap. Dicoba lagi saat /health dipanggil.")
        return "tidak terjangkau"


db_ready = False


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global db_ready
    db_ready = init_db() == "ok"
    yield


app = FastAPI(title="LEDY MOTOR API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def db_status(db: Session) -> str:
    try:
        db.execute(text("SELECT 1"))
        return "ok"
    except Exception:
        return "tidak terjangkau"


@app.get("/health")
def health(db: Session = Depends(get_db)):
    global db_ready
    status = db_status(db)
    if status == "ok" and not db_ready:  # database baru menyala setelah backend
        status = init_db()
        db_ready = status == "ok"
    return {
        "status": "ok",
        "database": status,
        "ai_configured": bool(settings.gemini_api_key),
        "ai_model": settings.ai_model,
    }


# Di bawah ini kemiripannya kebetulan, jangan disodorkan sebagai kasus serupa.
MIN_SIMILARITY = 0.2


def similar_cases(db: Session, query: str, limit: int = 3) -> list[JournalCase]:
    """Kasus terverifikasi terdekat. PostgreSQL memakai pgvector cosine,
    database lain memakai cosine Python atas embedding yang sama."""
    vector = hash_embedding(query)
    try:
        if engine.dialect.name == "postgresql":
            stmt = (
                select(JournalCase)
                .where(
                    JournalCase.verified.is_(True),
                    JournalCase.embedding.is_not(None),
                    JournalCase.embedding.cosine_distance(vector) <= 1 - MIN_SIMILARITY,
                )
                .order_by(JournalCase.embedding.cosine_distance(vector))
                .limit(limit)
            )
            return list(db.scalars(stmt))
    except Exception:
        db.rollback()
    cases = list(db.scalars(select(JournalCase).where(JournalCase.verified.is_(True))))

    def cosine(case: JournalCase) -> float:
        emb = case.embedding or []
        if len(emb) != len(vector):
            return -1.0
        dot = sum(a * b for a, b in zip(emb, vector))
        norm = math.sqrt(sum(a * a for a in emb)) or 1.0
        return dot / norm

    scored = [c for c in cases if cosine(c) >= MIN_SIMILARITY]
    return sorted(scored, key=cosine, reverse=True)[:limit]


@app.post("/api/v1/diagnose", response_model=DiagnoseResponse)
def diagnose(payload: DiagnoseRequest, db: Session = Depends(get_db)):
    # Sanitasi lapis backend: data pribadi tidak boleh lolos ke AI eksternal
    # walaupun frontend mengirimkannya.
    clean = sanitize_payload(payload.model_dump())

    manual = clean.get("manual_spec")
    if not manual:
        model_name = str(clean.get("motor", {}).get("model", ""))
        spec = db.scalar(
            select(ManualSpec).where(ManualSpec.motor_model.ilike(f"%{model_name}%"))
        ) if model_name else None
        if spec:
            manual = {"motor_model": spec.motor_model, "thresholds": spec.thresholds, "notes": spec.notes}

    query = " ".join([
        str(clean.get("motor", {}).get("model", "")),
        " ".join(clean.get("complaints", [])),
        str(clean.get("notes", "")),
        " ".join(clean.get("dtc_active", [])),
    ])
    cases = []
    try:
        cases = similar_cases(db, query, limit=3)
    except Exception:
        db.rollback()

    context = {
        **clean,
        "manual_reference": manual,
        "similar_verified_workshop_cases": [
            {
                "motor_model": c.motor_model, "complaint": c.complaint, "dtc": c.dtc,
                "actual_cause": c.actual_cause, "action_taken": c.action_taken,
            }
            for c in cases
        ],
    }
    context = sanitize_payload(context)
    diagnosis = run_diagnosis(context)
    return DiagnoseResponse(
        diagnosis=diagnosis,
        references={"manual": bool(manual), "journal_cases": len(cases)},
    )


@app.get("/api/v1/journal")
def list_journal(db: Session = Depends(get_db)):
    cases = db.scalars(select(JournalCase).order_by(JournalCase.created_at.desc()).limit(5000))
    return {"results": [_case_dict(c) for c in cases]}


@app.get("/api/v1/journal/search")
def search_journal(q: str = Query(default=""), db: Session = Depends(get_db)):
    cases = similar_cases(db, q, limit=5) if q else []
    return {"results": [_case_dict(c) for c in cases]}


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _iso(value: datetime) -> str:
    # Format sama dengan Date.toISOString() supaya bisa dibandingkan sebagai teks.
    utc = _utc(value).astimezone(timezone.utc)
    return utc.strftime("%Y-%m-%dT%H:%M:%S.") + f"{utc.microsecond // 1000:03d}Z"


def _case_dict(case: JournalCase) -> dict:
    return {
        "client_id": case.client_id, "motor_model": case.motor_model, "km": case.km,
        "complaint": case.complaint, "dtc": case.dtc,
        "snapshot_summary": case.snapshot_summary, "ai_summary": case.ai_summary,
        "actual_cause": case.actual_cause, "action_taken": case.action_taken,
        "verified": case.verified, "checklist": case.checklist or [],
        "created_at": _iso(case.created_at), "updated_at": _iso(case.updated_at),
    }


@app.get("/api/v1/specs")
def list_specs(db: Session = Depends(get_db)):
    specs = db.scalars(select(ManualSpec))
    return {"results": [
        {"profile_id": s.profile_id, "motor_model": s.motor_model,
         "thresholds": s.thresholds, "notes": s.notes}
        for s in specs
    ]}


@app.post("/api/v1/sync")
def sync(payload: SyncRequest, db: Session = Depends(get_db)):
    # Sinkronisasi hanya menerima data teknis. Skema JournalIn memang tidak
    # punya kolom nama, HP, alamat, atau plat nomor.
    journal_count = 0
    for item in payload.journal:
        case = db.scalar(select(JournalCase).where(JournalCase.client_id == item.client_id))
        if case is None:
            case = JournalCase(client_id=item.client_id, motor_model=item.motor_model, complaint=item.complaint)
            db.add(case)
        elif item.updated_at and _utc(item.updated_at) < _utc(case.updated_at):
            continue  # server punya versi lebih baru dari perangkat lain
        for field, value in item.model_dump(exclude={"created_at", "updated_at"}).items():
            setattr(case, field, value)
        now = datetime.now(timezone.utc)
        case.created_at = item.created_at or case.created_at or now
        case.updated_at = item.updated_at or now
        case.refresh_embedding()
        journal_count += 1
    specs_count = 0
    for item in payload.specs:
        spec = db.scalar(select(ManualSpec).where(ManualSpec.profile_id == item.profile_id))
        if spec is None:
            spec = ManualSpec(profile_id=item.profile_id, motor_model=item.motor_model)
            db.add(spec)
        spec.motor_model = item.motor_model
        spec.thresholds = item.thresholds
        spec.notes = item.notes
        spec.refresh_embedding()
        specs_count += 1
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Sinkron gagal disimpan ke PostgreSQL.") from exc
    return {"journal_upserted": journal_count, "specs_upserted": specs_count}


@app.post("/api/v1/specs/extract")
def extract_specs(payload: dict = Body(...)):
    """Impor spesifikasi BPR dibantu AI. Semua hasil berstatus DRAFT_REVIEW,
    baru aktif setelah mekanik meninjau dan mengonfirmasi di aplikasi."""
    raw_text = payload.get("text", "")
    if not isinstance(raw_text, str):
        raise HTTPException(status_code=422, detail="Field text harus berupa teks.")
    if len(raw_text) > MAX_EXTRACT_TEXT_CHARS:
        raise HTTPException(
            status_code=413,
            detail=(
                f"Teks spesifikasi terlalu panjang, maksimal "
                f"{MAX_EXTRACT_TEXT_CHARS} karakter. Kirim per bagian tabel."
            ),
        )
    # Saring data pribadi yang ikut tertempel sebelum teks ke AI eksternal.
    text = clean_text(raw_text).strip()
    if not text:
        raise HTTPException(status_code=422, detail="Teks tabel spesifikasi kosong.")
    rules = extract_spec_rules(text)
    return {"rules": rules, "source_status": "DRAFT_REVIEW",
            "note": "Tinjau dan edit setiap baris, lalu konfirmasi sebelum diterapkan sebagai standar."}
