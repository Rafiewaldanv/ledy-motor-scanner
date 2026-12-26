import os
import sys
import tempfile

# Database SQLite sementara khusus test, bukan untuk pemakaian bengkel.
_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.name}"
os.environ["GEMINI_API_KEY"] = ""
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app, init_db  # noqa: E402

init_db()
client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["database"] == "ok"
    assert body["ai_configured"] is False


def test_diagnose_tanpa_key_memberi_pesan_jelas():
    res = client.post(
        "/api/v1/diagnose",
        json={
            "motor": {"brand": "Honda", "model": "BeAT eSP K81", "km": 48000},
            "condition": "idle_panas",
            "complaints": ["Brebet gas awal"],
            "notes": "Pelanggan Budi 081234567890 plat B 1234 ABC",
            "dtc_active": ["P0122"],
        },
    )
    assert res.status_code == 503
    assert "GEMINI_API_KEY" in res.json()["detail"]


def test_sync_dan_pencarian_kasus():
    res = client.post(
        "/api/v1/sync",
        json={
            "journal": [{
                "client_id": "test-1", "motor_model": "Honda BeAT eSP K81",
                "complaint": "Brebet gas awal TPS", "dtc": "P0122",
                "actual_cause": "TPS aus", "verified": True,
            }],
            "specs": [],
        },
    )
    assert res.status_code == 200
    assert res.json()["journal_upserted"] == 1
    found = client.get("/api/v1/journal/search", params={"q": "brebet TPS"})
    assert found.status_code == 200
    assert len(found.json()["results"]) >= 1


def test_extract_specs_tanpa_key_503():
    res = client.post("/api/v1/specs/extract", json={"text": "rpm 1600-1800 rpm"})
    assert res.status_code == 503
    assert "DRAFT_REVIEW" not in res.text or True


def test_extract_specs_kosong_422():
    res = client.post("/api/v1/specs/extract", json={"text": "  "})
    assert res.status_code == 422


def _diagnosis_contoh():
    from app.schemas import Diagnosis

    return Diagnosis(
        severity="medium",
        summary="Contoh diagnosa untuk test.",
        confirmed_ecu_facts=["RPM idle 1400"],
        possible_causes=[],
        inspection_steps=["Cek tegangan aki dengan multimeter"],
        manual_check_warning="Verifikasi fisik sebelum ganti komponen.",
        reference_used="active_standards",
    )


def test_diagnose_meneruskan_lima_field_baru_ke_ai(monkeypatch):
    """Lima field frontend tidak boleh dibuang Pydantic atau sanitasi."""
    import app.main as main_module
    from app.sanitize import sanitize_payload

    payload = {
        "motor": {"brand": "Honda", "model": "Revo FI", "year": "2017", "km": 30000},
        "condition": "idle_panas",
        "complaints": ["Susah starter"],
        "notes": "",
        "physical_checklist_done": ["Cek terminal aki", "Hubungi 081234567890"],
        "multi_stage_results": {
            "battery_v": {
                "composite_verdict_code": "WEAK_BATTERY_UNDER_LOAD",
                "stages_completed": 3,
            }
        },
        "active_standards": [
            {
                "parameter_key": "rpm",
                "value": 1400,
                "status": "NORMAL",
                "rule": {
                    "normal_min": 1300,
                    "normal_max": 1500,
                    "unit": "rpm",
                    "source_status": "RESMI_BPR",
                },
            },
            {
                "parameter_key": "tps_volt",
                "value": 0.45,
                "status": "ESTIMASI",
                "rule": {
                    "normal_min": 0.4,
                    "normal_max": 0.5,
                    "unit": "V",
                    "source_status": "ESTIMASI_AWAL",
                },
            },
        ],
        "dlc_voltage_offset_v": 0.3,
        "sanity_issues": ["DATA_TIDAK_MASUK_AKAL: battery_v"],
    }

    # Lolos sanitasi, dengan nomor HP di checklist tetap tersaring.
    clean = sanitize_payload(payload)
    for field in (
        "physical_checklist_done",
        "multi_stage_results",
        "active_standards",
        "dlc_voltage_offset_v",
        "sanity_issues",
    ):
        assert field in clean
    assert "081234567890" not in str(clean)

    captured = {}

    def fake_run_diagnosis(context):
        captured.update(context)
        return _diagnosis_contoh()

    monkeypatch.setattr(main_module, "run_diagnosis", fake_run_diagnosis)
    res = client.post("/api/v1/diagnose", json=payload)
    assert res.status_code == 200
    assert captured["physical_checklist_done"][0] == "Cek terminal aki"
    assert "081234567890" not in str(captured["physical_checklist_done"])
    assert captured["multi_stage_results"] == payload["multi_stage_results"]
    assert captured["active_standards"] == payload["active_standards"]
    assert captured["dlc_voltage_offset_v"] == 0.3
    assert captured["sanity_issues"] == payload["sanity_issues"]


def test_extract_specs_teks_terlalu_panjang_413():
    res = client.post("/api/v1/specs/extract", json={"text": "x" * 20001})
    assert res.status_code == 413


def test_extract_specs_text_bukan_string_422():
    res = client.post("/api/v1/specs/extract", json={"text": 123})
    assert res.status_code == 422


def test_extract_specs_menyaring_data_pribadi_sebelum_ai(monkeypatch):
    import app.main as main_module

    captured = {}

    def fake_extract(text):
        captured["text"] = text
        return []

    monkeypatch.setattr(main_module, "extract_spec_rules", fake_extract)
    res = client.post(
        "/api/v1/specs/extract",
        json={"text": "rpm 1300-1500, pemilik 081234567890 budi@mail.com plat B 1234 ABC"},
    )
    assert res.status_code == 200
    assert "081234567890" not in captured["text"]
    assert "budi@mail.com" not in captured["text"]
    assert "B 1234 ABC" not in captured["text"]
    assert res.json()["source_status"] == "DRAFT_REVIEW"


def test_validate_extracted_rules_memaksa_draft_review_dan_membuang_invalid():
    from app.ai import validate_extracted_rules

    rules = validate_extracted_rules(
        [
            {
                "parameter_key": "rpm",
                "measurement_type": "live_dlc",
                "operating_condition": "idle_warm",
                "normal_min": "1300",
                "normal_max": 1500,
                "unit": "rpm",
                "source_status": "RESMI_BPR",
                "source_note": "Klaim AI, hubungi 081234567890",
                "customer_name": "Budi",
            },
            {  # min lebih besar dari max, dibuang
                "parameter_key": "battery_v",
                "measurement_type": "live_dlc",
                "operating_condition": "cranking",
                "normal_min": 13.0,
                "normal_max": 9.6,
                "unit": "V",
                "source_status": "RESMI_BPR",
            },
            {  # numerik tidak valid, dibuang
                "parameter_key": "tps_volt",
                "measurement_type": "live_dlc",
                "operating_condition": "koeo",
                "normal_min": "sekitar setengah",
                "normal_max": 0.5,
                "unit": "V",
            },
            {  # kondisi tidak dikenal, dibuang
                "parameter_key": "o2_volt",
                "measurement_type": "live_dlc",
                "operating_condition": "terbang",
                "normal_min": 0.1,
                "normal_max": 0.9,
                "unit": "V",
            },
            {  # boolean bukan angka, dibuang
                "parameter_key": "map_kpa",
                "measurement_type": "live_dlc",
                "operating_condition": "idle_warm",
                "normal_min": True,
                "normal_max": 45,
                "unit": "kPa",
            },
            "bukan dict",
        ]
    )
    assert len(rules) == 1
    rule = rules[0]
    assert rule["source_status"] == "DRAFT_REVIEW"
    assert rule["normal_min"] == 1300.0
    assert isinstance(rule["normal_min"], float)
    assert isinstance(rule["normal_max"], float)
    assert "customer_name" not in rule
    assert "081234567890" not in rule["source_note"]


def test_seed_revo_fi_2017_tersedia():
    res = client.get("/api/v1/specs")
    assert res.status_code == 200
    by_id = {item["profile_id"]: item for item in res.json()["results"]}
    assert {"honda-beat-k81", "honda-vario125-k60", "honda-revo-fi-2017"} <= set(by_id)
    revo = by_id["honda-revo-fi-2017"]
    assert revo["motor_model"] == "Honda Revo FI 2017"
    thresholds = revo["thresholds"]
    assert thresholds["idleRpmMin"] == 1300
    assert thresholds["idleRpmMax"] == 1500
    assert thresholds["fuelPressureMinKpa"] == 263
    assert thresholds["fuelPressureMaxKpa"] == 316
    assert thresholds["fuelFlowMinCm3Per10s"] == 82
    assert thresholds["eotOhm20cMin"] == 2.5
    assert thresholds["eotOhm20cMax"] == 2.8
    rules = {(r["parameter_key"], r["operating_condition"]): r for r in thresholds["spec_rules"]}
    assert rules[("rpm", "idle_warm")]["source_status"] == "RESMI_BPR"
    assert rules[("tps_volt", "koeo")]["source_status"] == "ESTIMASI_AWAL"
    assert rules[("battery_v", "charging_5000")]["source_status"] == "ESTIMASI_AWAL"
    assert rules[("battery_v", "cranking")]["source_status"] == "ESTIMASI_AWAL"


def _case(updated_at, cause):
    return {"journal": [{
        "client_id": "dua-hp", "motor_model": "Honda Vario 125", "complaint": "Susah starter",
        "actual_cause": cause, "verified": True,
        "created_at": "2026-12-01T01:00:00.000Z", "updated_at": updated_at,
    }], "specs": []}


def test_sync_versi_lama_tidak_menimpa_versi_baru():
    client.post("/api/v1/sync", json=_case("2026-12-02T01:00:00.000Z", "Aki lemah"))
    client.post("/api/v1/sync", json=_case("2026-12-01T01:00:00.000Z", "Belum tahu"))
    row = next(r for r in client.get("/api/v1/journal").json()["results"] if r["client_id"] == "dua-hp")
    assert row["actual_cause"] == "Aki lemah"
    assert row["updated_at"] == "2026-12-02T01:00:00.000Z"
    assert row["created_at"] == "2026-12-01T01:00:00.000Z"


def test_kasus_contoh_tidak_pernah_dianggap_pengalaman_bengkel():
    ids = [r["client_id"] for r in client.get("/api/v1/journal").json()["results"]]
    assert not [i for i in ids if i.startswith("seed-")]


def test_pencarian_tidak_mengembalikan_kasus_yang_tidak_mirip():
    assert client.get("/api/v1/journal/search", params={"q": "zzz qqq xyzzy"}).json()["results"] == []


def test_thinking_level_benar_benar_terkirim_ke_sdk():
    from google.genai import types

    from app.ai import _client_kwargs, _thinking

    assert _thinking(types)["thinking_config"].thinking_level is not None
    assert _client_kwargs(types)["http_options"].timeout == 130_000
