CREATE TABLE IF NOT EXISTS presensi (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kode_qr TEXT NOT NULL,
    nama_pegawai TEXT NOT NULL,
    kategori TEXT NOT NULL,
    lokasi TEXT NOT NULL,
    jarak_meter INTEGER,
    tugas_luar INTEGER NOT NULL DEFAULT 0,
    latitude REAL,
    longitude REAL,
    waktu_client TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_presensi_kode_qr ON presensi (kode_qr);
CREATE INDEX IF NOT EXISTS idx_presensi_created_at ON presensi (created_at);
