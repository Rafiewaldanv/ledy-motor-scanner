import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.sanitize import sanitize_payload  # noqa: E402


def test_membuang_kunci_data_pribadi_di_semua_tingkat():
    payload = {
        "motor": {"model": "BeAT eSP K81"},
        "customer_name": "Budi",
        "phone": "081234567890",
        "plate": "B 1234 ABC",
        "nested": {"alamat": "Jalan Merdeka 1", "notes": "brebet"},
    }
    clean = sanitize_payload(payload)
    assert clean == {"motor": {"model": "BeAT eSP K81"}, "nested": {"notes": "brebet"}}


def test_menyamarkan_hp_email_dan_plat_di_teks_bebas():
    clean = sanitize_payload(
        {"notes": "Hubungi 0812-3456-7890 atau budi@mail.com, plat B 1234 ABC, kode P0122"}
    )
    text = clean["notes"]
    assert "0812" not in text
    assert "budi@mail.com" not in text
    assert "B 1234 ABC" not in text
    assert "P0122" in text  # kode DTC tidak boleh ikut tersaring


def test_data_teknis_tidak_berubah():
    payload = {"snapshot_stats": {"rpm": {"avg": 1550}}, "dtc_active": ["P0122"]}
    assert sanitize_payload(payload) == payload


def test_istilah_teknis_dan_nama_motor_tidak_dianggap_plat():
    for text in ("O2 V", "TP 5 V", "Honda CB150R StreetFire", "K 60 A", "aki 12 V", "BeAT K81 idle", "s 100 rpm"):
        assert sanitize_payload({"notes": text})["notes"] == text


def test_plat_huruf_kecil_dan_tanpa_spasi_tetap_disaring():
    for text in ("motor b 1234 abc", "plat AB1234XY", "D 45 F"):
        assert "disaring" in sanitize_payload({"notes": text})["notes"]
