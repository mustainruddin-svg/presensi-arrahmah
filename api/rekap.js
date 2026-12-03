module.exports = async function handler(req, res) {
    if (req.method === "OPTIONS") {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pin");
        return res.status(200).end();
    }

    if (req.method !== "GET") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    const expectedPin = process.env.ADMIN_PIN || "7788";
    const providedPin = req.headers["x-admin-pin"] || req.query?.pin;
    if (providedPin !== expectedPin) {
        return res.status(401).json({ error: "PIN tidak valid." });
    }

    const dbUrl = (process.env.TURSO_DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
    const authToken = (process.env.TURSO_AUTH_TOKEN || "").trim().replace(/^["']|["']$/g, "");

    if (!dbUrl || !authToken) {
        return res.status(500).json({ error: "Konfigurasi Turso belum diatur di Vercel Environment Variables." });
    }

    try {
        const tanggal = typeof req.query?.tanggal === "string" ? req.query.tanggal.trim() : "";
        const tugasLuar = typeof req.query?.tugas_luar === "string" ? req.query.tugas_luar.trim() : "all";

        const conditions = [];
        const args = [];

        if (tanggal && /^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
            conditions.push("date(created_at, '+8 hours') = ?");
            args.push({ type: "text", value: tanggal });
        }

        if (tugasLuar === "1" || tugasLuar === "0") {
            conditions.push("tugas_luar = ?");
            args.push({ type: "integer", value: tugasLuar });
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
        const sql = `
            SELECT
                id,
                kode_qr,
                nama_pegawai,
                kategori,
                lokasi,
                jarak_meter,
                tugas_luar,
                latitude,
                longitude,
                waktu_client,
                datetime(created_at, '+8 hours') AS waktu_wita
            FROM presensi
            ${whereClause}
            ORDER BY id DESC
            LIMIT 300
        `;

        const endpoint = `${dbUrl.replace(/^libsql:\/\//, "https://").replace(/\/$/, "")}/v2/pipeline`;
        const tursoRes = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${authToken}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                requests: [
                    { type: "execute", stmt: { sql, args } },
                    { type: "close" }
                ]
            })
        });

        const rawText = await tursoRes.text();
        let payload;
        try {
            payload = JSON.parse(rawText);
        } catch {
            return res.status(502).json({
                error: `Turso HTTP ${tursoRes.status}`,
                detail: rawText.slice(0, 300)
            });
        }

        const firstResult = payload?.results?.[0];

        if (!tursoRes.ok || firstResult?.type === "error") {
            return res.status(502).json({
                error: "Gagal mengambil data dari Turso",
                detail: firstResult?.error?.message || firstResult?.error || payload
            });
        }

        const cols = firstResult.response.result.cols.map((c) => c.name);
        const rows = firstResult.response.result.rows.map((row) => {
            const obj = {};
            cols.forEach((colName, idx) => {
                const cell = row[idx];
                if (!cell || cell.type === "null") {
                    obj[colName] = null;
                } else if (cell.type === "integer") {
                    obj[colName] = Number(cell.value);
                } else if (cell.type === "float") {
                    obj[colName] = Number(cell.value);
                } else {
                    obj[colName] = cell.value;
                }
            });
            return obj;
        });

        return res.status(200).json({ ok: true, count: rows.length, rows });
    } catch (err) {
        return res.status(500).json({ error: "Server error", message: err.message });
    }
};
