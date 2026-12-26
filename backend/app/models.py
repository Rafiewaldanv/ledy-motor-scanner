import hashlib
import math
import re
from datetime import datetime, timezone

from pgvector.sqlalchemy import Vector
from sqlalchemy import JSON, Boolean, DateTime, Integer, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

EMBED_DIM = 384


class Base(DeclarativeBase):
    pass


def hash_embedding(text: str, dim: int = EMBED_DIM) -> list[float]:
    """Embedding lokal deterministik dari kata, tanpa API eksternal.

    Dipakai untuk pencarian kemiripan jurnal di pgvector. Ini pencarian
    kemiripan kata berbobot, bukan embedding semantik model bahasa, dan
    ditulis apa adanya supaya tidak melebihkan kemampuan.
    """
    vector = [0.0] * dim
    for token in re.findall(r"[a-z0-9]+", text.lower()):
        digest = hashlib.sha256(token.encode()).digest()
        index = int.from_bytes(digest[:4], "little") % dim
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vector[index] += sign
    norm = math.sqrt(sum(v * v for v in vector)) or 1.0
    return [v / norm for v in vector]


class JournalCase(Base):
    __tablename__ = "journal_cases"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    client_id: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    motor_model: Mapped[str] = mapped_column(String(160), index=True)
    km: Mapped[int] = mapped_column(Integer, default=0)
    complaint: Mapped[str] = mapped_column(Text)
    dtc: Mapped[str] = mapped_column(String(200), default="")
    snapshot_summary: Mapped[str] = mapped_column(Text, default="")
    ai_summary: Mapped[str] = mapped_column(Text, default="")
    actual_cause: Mapped[str] = mapped_column(Text, default="")
    action_taken: Mapped[str] = mapped_column(Text, default="")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    checklist = mapped_column(JSON, default=list)
    embedding = mapped_column(
        Vector(EMBED_DIM).with_variant(JSON, "sqlite"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    def refresh_embedding(self) -> None:
        self.embedding = hash_embedding(
            f"{self.motor_model} {self.complaint} {self.dtc} {self.actual_cause}"
        )


class ManualSpec(Base):
    __tablename__ = "manual_specs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_id: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    motor_model: Mapped[str] = mapped_column(String(160))
    thresholds = mapped_column(JSON, default=dict)
    notes: Mapped[str] = mapped_column(Text, default="")
    embedding = mapped_column(
        Vector(EMBED_DIM).with_variant(JSON, "sqlite"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    def refresh_embedding(self) -> None:
        self.embedding = hash_embedding(f"{self.motor_model} {self.notes}")
