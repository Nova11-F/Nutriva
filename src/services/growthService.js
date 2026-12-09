import { supabase } from "./supabase";
import { ageInMonthsAt, assessMeasurement } from "../lib/whoGrowth";

/**
 * Z-score memakai tabel LMS resmi WHO Child Growth Standards 2006 (src/lib/whoGrowth.js),
 * identik dengan engine Python di AI service.
 */
export const ZSCORE_METHOD = "who_lms_2006";
const LOCAL_GROWTH_KEY = "nutriva_growth_records";

/** Dipertahankan untuk kompatibilitas pemanggil lama. */
export function calculateZScores(ageMonths, weightKg, heightCm, gender = "Perempuan") {
  const r = assessMeasurement({ ageMonths, gender, weightKg, heightCm });
  return {
    z_score_waz: r.zWaz,
    z_score_haz: r.zHaz,
    z_score_whz: r.zWhz,
    needs_attention: r.needsAttention,
    insight_status: r.insightStatus,
    insight_message: r.insightMessage,
  };
}

function getLocalRecords(childId) {
  try {
    const raw = localStorage.getItem(LOCAL_GROWTH_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return childId ? list.filter((r) => String(r.childId) === String(childId)) : [];
  } catch {
    return [];
  }
}

function latestLocalRecord(records) {
  return [...records].sort((a, b) =>
    String(b.date).localeCompare(String(a.date)) ||
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  )[0] || null;
}

function mapRow(row) {
  const base = {
    id: row.id,
    childId: row.child_id,
    date: row.measurement_date,
    ageInMonths: Number(row.age_in_months) || 0,
    weight: Number(row.weight_kg) || 0,
    height: Number(row.height_cm) || 0,
    headCircumference: row.head_circumference_cm ? Number(row.head_circumference_cm) : null,
    zScoreWaz: row.z_score_waz,
    zScoreHaz: row.z_score_haz,
    zScoreWhz: row.z_score_whz,
    needsAttention: row.needs_attention,
    insightStatus: row.insight_status,
    insightMessage: row.insight_message,
    createdAt: row.created_at,
    persistence: "database",
  };
  // Baris lama (rumus aproksimasi) atau baris awal dari trigger (tanpa z-score): hitung ulang untuk tampilan.
  const gender = row.children?.gender;
  if (row.zscore_method !== ZSCORE_METHOD && gender && base.weight > 0 && base.height > 0) {
    try {
      const r = assessMeasurement({
        ageMonths: Math.floor(base.ageInMonths),
        gender,
        weightKg: base.weight,
        heightCm: base.height,
      });
      Object.assign(base, {
        zScoreWaz: r.zWaz,
        zScoreHaz: r.zHaz,
        zScoreWhz: r.zWhz,
        needsAttention: r.needsAttention,
        insightStatus: r.insightStatus,
        insightMessage: r.insightMessage,
      });
    } catch (err) {
      console.warn("Gagal menghitung ulang z-score:", err.message);
    }
  }
  return base;
}

async function insertRecord(payload) {
  let cleanPayload = { ...payload };
  let res = await supabase.from("growth_records").insert([cleanPayload]).select().single();

  // Migrasi 20261103 belum dijalankan -> kolom zscore_method belum ada; simpan tanpa kolom itu.
  if (res.error && /zscore_method/i.test(res.error.message || "")) {
    delete cleanPayload.zscore_method;
    res = await supabase.from("growth_records").insert([cleanPayload]).select().single();
  }

  return res;
}

export const growthService = {
  /** Lengkapi baris awal dari trigger; retry memperbarui baris yang sama. */
  async saveInitial({ childId, date, weight, height, headCircumference, birthDate, gender }) {
    const age = ageInMonthsAt(birthDate, date);
    const r = assessMeasurement({ ageMonths: age, gender, weightKg: Number(weight), heightCm: Number(height) });
    const { data: rows, error: readError } = await supabase.from("growth_records")
      .select("id").eq("child_id", childId).order("created_at", { ascending: true }).limit(1);
    if (readError) throw readError;
    if (!rows?.length) throw new Error("Profil anak tersimpan, tetapi baris pengukuran awal belum dibuat oleh Supabase. Coba lagi setelah layanan pulih.");
    const payload = {
      measurement_date: date, age_in_months: age, weight_kg: Number(weight), height_cm: Number(height),
      head_circumference_cm: headCircumference ? Number(headCircumference) : null,
      z_score_waz: r.zWaz, z_score_haz: r.zHaz, z_score_whz: r.zWhz,
      needs_attention: r.needsAttention, insight_status: r.insightStatus, insight_message: r.insightMessage,
    };
    const { data, error } = await supabase.from("growth_records").update(payload).eq("id", rows[0].id).select().single();
    if (error) throw error;
    return { ...mapRow(data), persistence: "database" };
  },
  /** Semua riwayat pertumbuhan anak (urut tanggal naik). */
  async getByChild(childId) {
    if (!childId) return [];
    const locals = getLocalRecords(childId);
    try {
      const { data, error } = await supabase
        .from("growth_records")
        .select("*, children(gender)")
        .eq("child_id", childId)
        .order("measurement_date", { ascending: true });

      if (!error && data && data.length > 0) {
        const dbRows = data.map(mapRow).map((row) => {
          if (row.headCircumference == null) {
            const match = locals.find((l) => l.id === row.id || l.date === row.date);
            if (match?.headCircumference) {
              return { ...row, headCircumference: match.headCircumference };
            }
          }
          return row;
        });
        const ids = new Set(dbRows.map((row) => row.id));
        const measurements = new Set(dbRows.map((row) => `${row.date}|${row.weight}|${row.height}`));
        return [...dbRows, ...locals.filter((row) => !ids.has(row.id) && !measurements.has(`${row.date}|${row.weight}|${row.height}`))]
          .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
      }
    } catch (err) {
      console.warn("Supabase query growth records error, falling back to local:", err.message);
    }

    // Fallback lokal jika data belum ada di Supabase atau offline
    return locals;
  },

  /** Pengukuran terakhir. */
  async getLatest(childId) {
    if (!childId) return null;
    const locals = getLocalRecords(childId);
    const latestLocal = latestLocalRecord(locals);
    try {
      const { data, error } = await supabase
        .from("growth_records")
        .select("*, children(gender)")
        .eq("child_id", childId)
        .order("measurement_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        const row = mapRow(data);
        if (row.headCircumference == null) {
          const match = locals.find((l) => l.id === row.id || l.date === row.date);
          if (match?.headCircumference) {
            row.headCircumference = match.headCircumference;
          }
        }
        return latestLocal && (String(latestLocal.date) > String(row.date) ||
          (String(latestLocal.date) === String(row.date) &&
            (latestLocal.weight !== row.weight || latestLocal.height !== row.height) &&
            String(latestLocal.createdAt || "") > String(row.createdAt || "")))
          ? latestLocal
          : row;
      }
    } catch (err) {
      console.warn("Supabase getLatest error:", err.message);
    }

    return latestLocal;
  },

  /**
   * Menambahkan pengukuran baru.
   * Usia dihitung dari tanggal lahir pada tanggal pengukuran bila `birthDate` diberikan.
   */
  async add({ childId, date, weight, height, headCircumference, ageInMonths, birthDate, gender, note }) {
    if (!childId) throw new Error("ID anak wajib diisi");
    if (!date) throw new Error("Tanggal pengukuran wajib diisi");
    if (!weight) throw new Error("Berat badan wajib diisi");
    if (!height) throw new Error("Tinggi badan wajib diisi");

    // Skema lama belum memiliki UNIQUE(child_id, measurement_date); cek sebelum INSERT
    // agar retry setelah respons jaringan terputus tidak membuat baris kedua.
    let existing = null;
    let checkError;
    try {
      const checked = await supabase.from("growth_records")
        .select("*").eq("child_id", childId).eq("measurement_date", date)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      existing = checked.data;
      checkError = checked.error;
    } catch (cause) {
      checkError = cause;
    }
    if (!checkError && existing) {
      if (Number(existing.weight_kg) === Number(weight) && Number(existing.height_cm) === Number(height) &&
        (headCircumference == null || Number(existing.head_circumference_cm) === Number(headCircumference))) {
        return { ...mapRow(existing), persistence: "database" };
      }
      throw new Error("Pengukuran pada tanggal ini sudah pernah dicatat.");
    }

    const effectiveGender = gender || "Laki-laki";
    const age = birthDate ? ageInMonthsAt(birthDate, date) : Math.floor(Number(ageInMonths) || 0);
    if (!Number.isFinite(age) || age < 0) throw new Error("Usia anak pada tanggal pengukuran tidak valid");

    const r = assessMeasurement({ ageMonths: age, gender: effectiveGender, weightKg: Number(weight), heightCm: Number(height) });
    const payload = {
      child_id: childId,
      measurement_date: date,
      age_in_months: age,
      weight_kg: Number(weight),
      height_cm: Number(height),
      head_circumference_cm: headCircumference ? Number(headCircumference) : null,
      z_score_waz: r.zWaz,
      z_score_haz: r.zHaz,
      z_score_whz: r.zWhz,
      needs_attention: r.needsAttention,
      insight_status: r.insightStatus,
      insight_message: r.insightMessage,
      zscore_method: ZSCORE_METHOD,
    };

    let savedRow = null;
    try {
      if (checkError) throw checkError;
      const { data, error } = await insertRecord(payload);
      if (!error && data) {
        savedRow = mapRow(data);
        if (headCircumference && savedRow.headCircumference == null) {
          savedRow.headCircumference = Number(headCircumference);
        }
      } else if (error && error.code === "23505") {
        throw new Error("Pengukuran pada tanggal ini sudah pernah dicatat.");
      } else if (error) {
        console.warn("Gagal simpan ke Supabase, simpan ke lokal:", error.message);
      }
    } catch (e) {
      if (e.message?.includes("sudah pernah dicatat")) throw e;
      console.warn("Gagal simpan ke Supabase, simpan ke lokal:", e.message);
    }

    // Simpan juga ke localStorage fallback
    const localRecord = {
      id: savedRow ? savedRow.id : "local-" + Date.now(),
      childId: childId,
      date: date,
      ageInMonths: age,
      weight: Number(weight),
      height: Number(height),
      headCircumference: headCircumference ? Number(headCircumference) : null,
      note: note || null,
      zScoreWaz: r.zWaz,
      zScoreHaz: r.zHaz,
      zScoreWhz: r.zWhz,
      needsAttention: r.needsAttention,
      insightStatus: r.insightStatus,
      insightMessage: r.insightMessage,
      createdAt: new Date().toISOString(),
      persistence: savedRow ? "database" : "local",
    };

    try {
      const raw = localStorage.getItem(LOCAL_GROWTH_KEY);
      const list = raw ? JSON.parse(raw) : [];
      const idx = list.findIndex(
        (r) => (savedRow && r.id === savedRow.id) || (String(r.childId) === String(childId) && r.date === date)
      );
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...localRecord };
      } else {
        list.push(localRecord);
      }
      localStorage.setItem(LOCAL_GROWTH_KEY, JSON.stringify(list));
    } catch (e) {
      if (!savedRow) throw new Error("Pengukuran gagal disimpan ke Supabase dan perangkat ini.", { cause: e });
      console.warn("Gagal membuat salinan lokal pengukuran:", e);
    }

    return savedRow ? { ...savedRow, persistence: "database" } : { ...localRecord, persistence: "local" };
  },

  /** Menghapus satu pengukuran. */
  async remove(id) {
    if (!id) throw new Error("ID pengukuran tidak valid.");
    const localOnly = String(id).startsWith("local-");
    if (!localOnly) {
      const { data, error } = await supabase.from("growth_records").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Pengukuran tidak ditemukan atau tidak dapat dihapus.");
    }
    try {
      const raw = localStorage.getItem(LOCAL_GROWTH_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (localOnly && !list.some((r) => r.id === id)) throw new Error("Pengukuran lokal tidak ditemukan.");
        localStorage.setItem(LOCAL_GROWTH_KEY, JSON.stringify(list.filter((r) => r.id !== id)));
      } else if (localOnly) {
        throw new Error("Pengukuran lokal tidak ditemukan.");
      }
    } catch (cause) {
      throw new Error(localOnly ? "Pengukuran lokal gagal dihapus." : "Pengukuran di Supabase sudah dihapus, tetapi salinan lokal gagal dibersihkan.", { cause });
    }
  },

  /** Menghapus semua riwayat pengukuran anak. */
  async removeByChild(childId) {
    if (!childId) throw new Error("ID anak tidak valid.");
    const { data, error } = await supabase.from("growth_records").delete().eq("child_id", childId).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Riwayat pengukuran tidak ditemukan atau tidak dapat dihapus.");
    try {
      const raw = localStorage.getItem(LOCAL_GROWTH_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        localStorage.setItem(LOCAL_GROWTH_KEY, JSON.stringify(list.filter((r) => r.childId !== childId)));
      }
    } catch (cause) {
      throw new Error("Riwayat lokal gagal dibersihkan.", { cause });
    }
  },
};
