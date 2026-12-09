import { supabase } from "./supabase";
import { cleanRiskFactors } from "../constants/riskFactorOptions";

/** Faktor risiko awal dari data onboarding (hanya yang benar-benar diisi orang tua). */
function riskFactorsFromOnboarding(data) {
  return cleanRiskFactors({
    birth_weight_kg: data.birthWeight,
    birth_length_cm: data.birthLength,
    exclusive_breastfeeding: data.feedingType === "asi_exclusive" ? "Yes" : undefined,
  });
}

function profileFromForm(data) {
  return {
    birthOrder: data.birthOrder,
    birthWeight: data.birthWeight,
    birthLength: data.birthLength,
    feedingType: data.feedingType,
    dislikedFoods: data.dislikedFoods,
    medicalConditions: data.medicalConditions,
    medicalNotes: data.medicalNotes,
    initialHeadCircumference: data.headCircumference,
  };
}

function mapChild(c) {
  const riskFactors = c.risk_factors || {};
  const profile = riskFactors.profile || {};
  return {
    ...c,
    photo: c.photo_url,
    birthDate: c.birth_date,
    initialWeight: c.initial_weight_kg,
    initialHeight: c.initial_height_cm,
    allergies: Array.isArray(c.avoided_foods) ? c.avoided_foods : null,
    avoidedFoods: Array.isArray(c.avoided_foods) ? c.avoided_foods : null,
    favoriteFoods: c.dietary_preferences || [],
    riskFactors,
    birthOrder: profile.birthOrder,
    birthWeight: profile.birthWeight ?? riskFactors.birth_weight_kg,
    birthLength: profile.birthLength ?? riskFactors.birth_length_cm,
    feedingType: profile.feedingType,
    dislikedFoods: profile.dislikedFoods || [],
    medicalConditions: profile.medicalConditions || [],
    medicalNotes: profile.medicalNotes || "",
    initialHeadCircumference: profile.initialHeadCircumference,
  };
}

export const childService = {
  /**
   * Mengambil semua profil anak milik user dari Supabase
   */
  async getAllByUserId(userId) {
    if (!userId) return [];
    const { data, error } = await supabase
      .from("children")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Gagal mengambil data anak:", error.message);
      throw error;
    }

    return (data || []).map(mapChild);
  },

  /**
   * Membuat profil anak baru di Supabase
   */
  async create(userId, data) {
    const payload = {
      user_id: userId,
      name: data.name,
      nickname: data.nickname || data.name.split(" ")[0],
      birth_date: data.birthDate,
      gender: data.gender,
      initial_weight_kg: data.weight,
      initial_height_cm: data.height,
      dietary_preferences: data.favoriteFoods || [],
      avoided_foods: data.allergies,
      photo_url: data.photo || null,
      risk_factors: {
        ...riskFactorsFromOnboarding(data),
        profile: profileFromForm(data),
      },
    };
    const { data: created, error } = await supabase.from("children").insert(payload).select().single();

    if (error) {
      console.error("Gagal membuat profil anak:", error.message);
      throw error;
    }

    return mapChild(created);
  },

  /**
   * Memperbarui profil anak di Supabase
   */
  async update(id, data) {
    const { data: current, error: readError } = await supabase
      .from("children")
      .select("*")
      .eq("id", id)
      .single();
    if (readError) throw readError;

    const updates = {
      updated_at: new Date().toISOString(),
    };
    if (data.name) {
      updates.name = data.name;
      updates.nickname = data.name.split(" ")[0];
    }
    if (data.birthDate) updates.birth_date = data.birthDate;
    if (data.gender) updates.gender = data.gender;
    if (data.weight !== undefined) updates.initial_weight_kg = data.weight;
    if (data.height !== undefined) updates.initial_height_cm = data.height;
    if (data.allergies !== undefined) updates.avoided_foods = data.allergies;
    if (data.favoriteFoods !== undefined) updates.dietary_preferences = data.favoriteFoods;
    if (data.photo !== undefined) updates.photo_url = data.photo;
    if (data.riskFactors || data.birthOrder !== undefined) {
      const existing = current.risk_factors || {};
      const riskFactors = data.riskFactors && data.birthOrder === undefined
        ? { ...cleanRiskFactors(data.riskFactors), profile: existing.profile }
        : { ...existing, ...riskFactorsFromOnboarding(data) };
      if (data.birthOrder !== undefined) {
        if (data.birthWeight == null) delete riskFactors.birth_weight_kg;
        if (data.birthLength == null) delete riskFactors.birth_length_cm;
        if (data.feedingType !== "asi_exclusive" && existing.exclusive_breastfeeding !== "No") {
          delete riskFactors.exclusive_breastfeeding;
        }
        riskFactors.profile = { ...riskFactors.profile, ...profileFromForm(data) };
      }
      updates.risk_factors = riskFactors;
    }

    const { data: updated, error } = await supabase
      .from("children")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Gagal update profil anak:", error.message);
      throw error;
    }

    return mapChild(updated);
  },

  /**
   * Menghapus profil anak dari Supabase
   */
  async remove(id) {
    const { data, error } = await supabase
      .from("children")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      console.error("Gagal menghapus profil anak:", error.message);
      throw error;
    }
    if (!data?.length) throw new Error("Profil anak tidak ditemukan atau tidak dapat dihapus.");
    for (const [key, field] of [
      ["nutriva_growth_records", "childId"],
      ["nutriva_food_logs_local", "child_id"],
      ["nutriva_saved_meal_plans", "child_id"],
    ]) {
      try {
        const rows = JSON.parse(localStorage.getItem(key) || "[]");
        localStorage.setItem(key, JSON.stringify(rows.filter((row) => row[field] !== id)));
      } catch (cause) {
        console.warn("Gagal membersihkan salinan lokal profil yang telah dihapus:", cause);
      }
    }
    try { localStorage.removeItem(`nutriva_recent_foods_local_${id}`); }
    catch (cause) { console.warn("Gagal membersihkan daftar makanan terbaru lokal:", cause); }
  },
};
