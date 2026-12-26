-- Inisialisasi PostgreSQL 16 + pgvector untuk LEDY MOTOR.
-- Tabel juga dibuat oleh SQLAlchemy saat backend start, file ini memastikan
-- ekstensi vector tersedia sejak database pertama kali dibuat.
CREATE EXTENSION IF NOT EXISTS vector;
