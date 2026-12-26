from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class PossibleCause(BaseModel):
    component: str
    category: Literal["sensor_elektrik", "mekanis_non_sensor"]
    probability: Literal["tinggi", "sedang", "rendah"]
    reason: str


class Diagnosis(BaseModel):
    severity: Literal["low", "medium", "high", "critical"]
    summary: str
    confirmed_ecu_facts: list[str]
    possible_causes: list[PossibleCause]
    inspection_steps: list[str]
    manual_check_warning: str
    reference_used: str


class DiagnoseRequest(BaseModel):
    motor: dict[str, Any]
    condition: str
    # 'simulator' berarti angka contoh, bukan motor asli.
    data_source: Literal["motor", "simulator"] = "motor"
    dtc_read: bool = True
    condition_label: str | None = None
    snapshot_stats: dict[str, Any] = Field(default_factory=dict)
    rule_engine: list[dict[str, Any]] = Field(default_factory=list)
    dtc_active: list[str] = Field(default_factory=list)
    dtc_history: list[str] = Field(default_factory=list)
    complaints: list[str] = Field(default_factory=list)
    notes: str = ""
    # Field berikut dikirim frontend dan wajib diteruskan ke AI. Tanpa
    # deklarasi eksplisit, Pydantic v2 membuangnya diam-diam.
    physical_checklist_done: list[str] = Field(default_factory=list)
    multi_stage_results: dict[str, Any] = Field(default_factory=dict)
    active_standards: list[dict[str, Any]] = Field(default_factory=list)
    dlc_voltage_offset_v: float = 0.0
    sanity_issues: list[str] = Field(default_factory=list)
    manual_spec: dict[str, Any] | None = None


class DiagnoseResponse(BaseModel):
    diagnosis: Diagnosis
    references: dict[str, Any]


class JournalIn(BaseModel):
    client_id: str = Field(min_length=1, max_length=80)
    motor_model: str = Field(max_length=160)
    km: int = 0
    complaint: str
    dtc: str = Field(default="", max_length=200)
    snapshot_summary: str = ""
    ai_summary: str = ""
    actual_cause: str = ""
    action_taken: str = ""
    verified: bool = False
    checklist: list[str] = Field(default_factory=list)
    # Waktu dari perangkat, ISO 8601. Dipakai menentukan versi terbaru saat sinkron.
    created_at: datetime | None = None
    updated_at: datetime | None = None


class SpecIn(BaseModel):
    profile_id: str
    motor_model: str
    thresholds: dict[str, Any]
    notes: str = ""


class SyncRequest(BaseModel):
    journal: list[JournalIn] = Field(default_factory=list)
    specs: list[SpecIn] = Field(default_factory=list)
