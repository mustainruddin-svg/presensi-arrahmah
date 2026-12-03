module.exports = async function handler(req, res) {
    if (req.method === "OPTIONS") {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");
        return res.status(200).end();
    }

    if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    const dbUrl = (process.env.TURSO_DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
    const authToken = (process.env.TURSO_AUTH_TOKEN || "").trim().replace(/^["']|["']$/g, "");

    if (!dbUrl || !authToken) {
        return res.status(500).json({ error: "Konfigurasi Turso belum diatur di Vercel Environment Variables." });
    }

    try {
        const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
        const {
            qr,
            teacherName,
            kategori,
            lokasi,
            jarak,
            tugasLuar,
            latitude,
            longitude,
            waktu
        } = body;

        if (!qr || !teacherName || !kategori || !lokasi) {
            return res.status(400).json({ error: "Data presensi tidak lengkap." });
        }

        const isTugasLuar = Boolean(tugasLuar);
        const hasCoords = isTugasLuar && typeof latitude === "number" && typeof longitude === "number";

        const endpoint = `${dbUrl.replace(/^libsql:\/\//, "https://").replace(/\/$/, "")}/v2/pipeline`;

        const args = [
            { type: "text", value: String(qr) },
            { type: "text", value: String(teacherName) },
            { type: "text", value: String(kategori) },
            { type: "text", value: String(lokasi) },
            typeof jarak === "number" ? { type: "integer", value: String(Math.round(jarak)) } : { type: "null" },
            { type: "integer", value: isTugasLuar ? "1" : "0" },
            hasCoords ? { type: "float", value: latitude } : { type: "null" },
            hasCoords ? { type: "float", value: longitude } : { type: "null" },
            waktu ? { type: "text", value: String(waktu) } : { type: "null" }
        ];

        const tursoRes = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${authToken}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                requests: [
                    {
                        type: "execute",
                        stmt: {
                            sql: `INSERT INTO presensi (
                                kode_qr, nama_pegawai, kategori, lokasi,
                                jarak_meter, tugas_luar, latitude, longitude, waktu_client
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                            args
                        }
                    },
                    { type: "close" }
                ]
            })
        });

        const rawText = await tursoRes.text();
        let result;
        try {
            result = JSON.parse(rawText);
        } catch {
            return res.status(502).json({
                error: `Turso HTTP ${tursoRes.status}`,
                detail: rawText.slice(0, 300)
            });
        }

        if (!tursoRes.ok || result?.results?.[0]?.type === "error") {
            return res.status(502).json({
                error: "Gagal menyimpan ke Turso",
                detail: result?.results?.[0]?.error || result
            });
        }

        return res.status(200).json({ ok: true });
    } catch (err) {
        return res.status(500).json({ error: "Server error", message: err.message });
    }
};
