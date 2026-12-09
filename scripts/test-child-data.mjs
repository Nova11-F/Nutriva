import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const childId = "b2c57df0-ffeb-4d69-b102-ed9462703c1e";
const userId = "73f806c5-e2da-4142-9aeb-8e326696528e";
const rows = { children: [], growth_records: [], food_logs: [], saved_meal_plans: [], chat_messages: [], profiles: [], recipes: [] };
let failQuery = null;
let zeroDelete = false;
let failWrite = false;
const stored = new Map();
const localStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => {
    if (failWrite) throw new Error("quota");
    stored.set(key, value);
  },
  removeItem: (key) => stored.delete(key),
};

function query(table) {
  let action = "select";
  let payload;
  let predicate = () => true;
  const orders = [];
  let max = Infinity;
  const chain = {
    select: () => chain,
    eq: (key, value) => {
      const previous = predicate;
      predicate = (row) => previous(row) && row[key] === value;
      return chain;
    },
    order: (key, { ascending }) => {
      orders.push({ key, ascending });
      return chain;
    },
    limit: (value) => { max = value; return chain; },
    insert: (value) => { action = "insert"; payload = value; return chain; },
    update: (value) => { action = "update"; payload = value; return chain; },
    delete: () => { action = "delete"; return chain; },
    single: () => Promise.resolve(run(true)),
    maybeSingle: () => Promise.resolve(run(true)),
    then: (resolve, reject) => Promise.resolve(run(false)).then(resolve, reject),
  };
  function run(single) {
    if (failQuery?.table === table && failQuery?.action === action) {
      if (failQuery.remaining > 0) failQuery.remaining -= 1;
      else return { data: null, error: new Error("RLS atau koneksi gagal") };
    }
    if (action === "insert") {
      const row = { ...(Array.isArray(payload) ? payload[0] : payload), id: table === "children" ? childId : `00000000-0000-4000-8000-${String(rows[table].length + 1).padStart(12, "0")}`, created_at: new Date().toISOString() };
      rows[table].push(row);
      return { data: single ? row : [row], error: null };
    }
    if (action === "update") {
      const row = rows[table].find(predicate);
      if (row) Object.assign(row, payload);
      return { data: single ? row ?? null : row ? [row] : [], error: null };
    }
    if (action === "delete") {
      const found = zeroDelete ? [] : rows[table].filter(predicate);
      rows[table] = rows[table].filter((row) => !found.includes(row));
      return { data: single ? found[0] ?? null : found, error: null };
    }
    const found = rows[table].filter(predicate).sort((a, b) => {
      for (const { key, ascending } of orders) {
        const result = String(a[key]).localeCompare(String(b[key]));
        if (result) return ascending ? result : -result;
      }
      return 0;
    }).slice(0, max);
    return { data: single ? found[0] ?? null : found, error: null };
  }
  return chain;
}

const context = vm.createContext({ console, localStorage });
const supabaseModule = new vm.SyntheticModule(["supabase"], function () {
  this.setExport("supabase", { from: query, auth: { getSession: async () => ({ data: { session: { user: { id: userId } } } }) } });
}, { context });
const whoModule = new vm.SyntheticModule(["ageInMonthsAt", "assessMeasurement", "toApiGender"], function () {
  this.setExport("ageInMonthsAt", () => 12);
  this.setExport("assessMeasurement", () => ({}));
  this.setExport("toApiGender", (g) => (g === "male" ? "M" : "F"));
}, { context });
const aiClientModule = new vm.SyntheticModule(["aiClient"], function () {
  this.setExport("aiClient", { chat: async () => ({ answer: "Jawaban uji", source_details: [], actions: [], route: "normal" }) });
}, { context });
const chatMessagesModule = new vm.SyntheticModule(["fakeReplies", "fallbackReply"], function () {
  this.setExport("fakeReplies", [{ keywords: ["menu"], reply: "Berikan telur" }]);
  this.setExport("fallbackReply", "Layanan terbatas. Periksa bahan dan konsultasikan dengan tenaga kesehatan.");
}, { context });
const recipesModule = new vm.SyntheticModule(["recipes"], function () { this.setExport("recipes", []); }, { context });
const nutritionModule = new vm.SyntheticModule(["calculatePortionNutrition"], function () {
  this.setExport("calculatePortionNutrition", () => ({ calories: 100 }));
}, { context });
const imagesModule = new vm.SyntheticModule(["getRecipeImage"], function () { this.setExport("getRecipeImage", () => ""); }, { context });
const modules = new Map();
async function load(path) {
  if (modules.has(path)) return modules.get(path);
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const module = new vm.SourceTextModule(source, { context, identifier: path });
  modules.set(path, module);
  await module.link((specifier) => {
    if (specifier === "./supabase") return supabaseModule;
    if (specifier === "./aiClient") return aiClientModule;
    if (specifier === "./growthService") return load("src/services/growthService.js");
    if (specifier === "../lib/whoGrowth") return whoModule;
    if (specifier === "../data/chatMessages") return chatMessagesModule;
    if (specifier === "../data/recipe") return recipesModule;
    if (specifier === "../utils/nutritionUtils") return nutritionModule;
    if (specifier === "../utils/recipeImages") return imagesModule;
    if (specifier === "../utils/formatDate" || specifier === "./formatDate") return load("src/utils/formatDate.js");
    if (specifier === "../utils/recipeSafety") return load("src/utils/recipeSafety.js");
    if (specifier === "../constants/riskFactorOptions") return load("src/constants/riskFactorOptions.js");
    if (specifier === "../../constants/childOptions") return load("src/constants/childOptions.js");
    throw new Error(`Unexpected import: ${specifier}`);
  });
  await module.evaluate();
  return module;
}

test("form meneruskan pengukuran dan alergi manual tanpa nilai dummy", async () => {
  const { buildChildData } = (await load("src/pages/onboarding/childProfileData.js")).namespace;
  const values = {
    name: " Aira ", birthDate: "2025-08-01", gender: "female",
    weight: "9.5", height: "73", headCircumference: "45",
    birthOrder: "2", photo: "", birthWeight: "3.2", birthLength: "49",
    feedingType: "asi_exclusive", allergies: ["Telur"],
    otherAllergies: ["Alpukat", "Telur"], favoriteFoods: [],
    dislikedFoods: [], medicalConditions: [], medicalNotes: " Catatan ",
  };
  const data = buildChildData(values);
  assert.equal(data.weight, 9.5);
  assert.equal(data.height, 73);
  assert.deepEqual(Array.from(data.allergies), ["Telur", "Alpukat"]);
  assert.equal(data.medicalNotes, "Catatan");
  values.allergies = ["Tidak ada alergi"];
  assert.deepEqual(Array.from(buildChildData(values).allergies), []);
});

test("profil anak tersimpan, dapat diedit berdasarkan UUID, dan tetap lengkap setelah dimuat ulang", async () => {
  const { childService } = (await load("src/services/childService.js")).namespace;
  const input = {
    name: "Aira", birthDate: "2025-08-01", gender: "female",
    weight: 9.5, height: 73, headCircumference: 45,
    birthOrder: 2, birthWeight: 3.2, birthLength: 49,
    feedingType: "asi_exclusive", allergies: ["Telur", "Udang", "Alpukat"],
    favoriteFoods: ["Pisang"], dislikedFoods: ["Bayam"],
    medicalConditions: ["Asma"], medicalNotes: "Catatan", photo: "photo-url",
  };
  const created = await childService.create(userId, input);
  assert.equal(created.id, childId);
  assert.equal(rows.children[0].initial_weight_kg, 9.5);
  assert.equal(rows.children[0].initial_height_cm, 73);
  assert.deepEqual(Array.from(rows.children[0].avoided_foods), input.allergies);
  assert.equal(created.birthOrder, 2);

  const edited = await childService.update(childId, {
    ...input, name: "Aira Baru", birthWeight: null, allergies: ["Telur", "Mangga"],
    medicalNotes: "Diperbarui", dislikedFoods: [],
  });
  assert.equal(edited.name, "Aira Baru");
  assert.equal(rows.children.length, 1);
  assert.equal(rows.children[0].id, childId);
  const [refreshed] = await childService.getAllByUserId(userId);
  assert.deepEqual(Array.from(refreshed.allergies), ["Telur", "Mangga"]);
  assert.equal(refreshed.birthWeight, undefined);
  assert.equal(refreshed.birthOrder, 2);
  assert.equal(refreshed.birthLength, 49);
  assert.equal(refreshed.feedingType, "asi_exclusive");
  assert.equal(refreshed.medicalNotes, "Diperbarui");
  assert.deepEqual(Array.from(refreshed.dislikedFoods), []);
  assert.deepEqual(Array.from(refreshed.medicalConditions), ["Asma"]);
  assert.deepEqual(Array.from(refreshed.favoriteFoods), ["Pisang"]);
  assert.equal(refreshed.initialWeight, 9.5);
  assert.equal(refreshed.initialHeight, 73);
  assert.equal(refreshed.initialHeadCircumference, 45);
  assert.equal(refreshed.photo, "photo-url");

  await childService.update(childId, { riskFactors: { mother_age: 30, exclusive_breastfeeding: "No" } });
  const [afterRiskEdit] = await childService.getAllByUserId(userId);
  assert.equal(afterRiskEdit.birthOrder, 2);
  assert.equal(afterRiskEdit.riskFactors.mother_age, 30);
  await childService.update(childId, { ...input, feedingType: "formula_mpasi" });
  const [afterFeedEdit] = await childService.getAllByUserId(userId);
  assert.equal(afterFeedEdit.riskFactors.exclusive_breastfeeding, "No");
  await childService.update(childId, { allergies: [] });
  assert.deepEqual(Array.from((await childService.getAllByUserId(userId))[0].allergies), []);
  rows.children[0].avoided_foods = null;
  assert.equal((await childService.getAllByUserId(userId))[0].allergies, null);
});

test("konteks asisten AI menyaring risk_factors.profile agar tidak ditolak 422", async () => {
  const { buildContext } = (await load("src/services/assistantService.js")).namespace;
  const childWithProfile = {
    id: childId,
    name: "Aira",
    birthDate: "2025-08-01",
    gender: "female",
    allergies: ["Telur"],
    favoriteFoods: ["Pisang"],
    risk_factors: {
      mother_age: 29,
      birth_length_cm: 50,
      profile: { birthOrder: 2, medicalNotes: "Catatan" },
    },
  };
  const ctx = await buildContext(childWithProfile, true, {
    date: new Date().toISOString().slice(0, 10),
    ageInMonths: 12,
    height: 75,
    weight: 9.5,
  });
  assert.equal(ctx.growth_input.profile, undefined);
  assert.equal(ctx.growth_input.mother_age, 29);
  assert.equal(ctx.growth_input.height_cm, 75);
  assert.equal((await buildContext({ ...childWithProfile, allergies: null }, true, null)).child_profile.allergies, undefined);
});

test("fallback asisten tidak menyebut bahan alergi ketika backend gagal", async () => {
  const { assistantService } = (await load("src/services/assistantService.js")).namespace;
  aiClientModule.setExport("aiClient", { chat: async () => { throw new Error("offline"); } });
  const reply = await assistantService.sendMessage({ id: childId, name: "Aira", birthDate: "2025-08-01", gender: "female", allergies: ["Telur"] }, "Menu untuk anak alergi telur");
  assert.equal(reply.degraded, true);
  assert.equal(reply.text.includes("Berikan telur"), false);
  aiClientModule.setExport("aiClient", { chat: async () => ({ answer: "Jawaban uji", source_details: [], actions: [], route: "normal" }) });
});

test("pengukuran terbaru dipilih per UUID tanpa data dummy", async () => {
  const { growthService } = (await load("src/services/growthService.js")).namespace;
  assert.equal(await growthService.getLatest(childId), null);
  stored.set("nutriva_growth_records", JSON.stringify([
    { id: "old", childId, date: "2026-01-01", weight: 8 },
    { id: "other", childId: "another-uuid", date: "2026-12-01", weight: 30 },
    { id: "new", childId, date: "2026-06-01", weight: 10 },
  ]));
  assert.equal((await growthService.getLatest(childId)).weight, 10);
  rows.growth_records.push({ id: "db-new", child_id: childId, measurement_date: "2026-07-01", weight_kg: 11, height_cm: 80, created_at: "2026-07-01" });
  assert.equal((await growthService.getLatest(childId)).weight, 11);
  stored.set("nutriva_growth_records", JSON.stringify([
    { id: "local-new", childId, date: "2026-08-01", weight: 12 },
  ]));
  assert.equal((await growthService.getLatest(childId)).weight, 12);
});

test("pemuatan anak gagal tidak berubah menjadi daftar kosong; hapus tanpa baris terkonfirmasi gagal", async () => {
  const { childService } = (await load("src/services/childService.js")).namespace;
  failQuery = { table: "children", action: "select" };
  await assert.rejects(childService.getAllByUserId(userId), /RLS/);
  failQuery = { table: "children", action: "delete" };
  await assert.rejects(childService.remove(childId), /RLS/);
  failQuery = null;
  zeroDelete = true;
  await assert.rejects(childService.remove(childId), /tidak ditemukan/);
  zeroDelete = false;
  assert.equal(rows.children.length, 1);
});

test("pengukuran awal memperbarui baris trigger secara idempotent dengan tanggal dan lingkar kepala asli", async () => {
  const { growthService } = (await load("src/services/growthService.js")).namespace;
  const initialId = "seed-trigger";
  const newChildId = "81f0474c-df4d-44ce-850d-88b2886d32c3";
  rows.growth_records.push({ id: initialId, child_id: newChildId, measurement_date: "2026-12-09", weight_kg: 9.5, height_cm: 73, created_at: "2026-12-09T00:00:00Z" });
  const input = { childId: newChildId, date: "2026-12-01", weight: 9.6, height: 74, headCircumference: 45, birthDate: "2025-08-01", gender: "female" };
  const before = rows.growth_records.length;
  const first = await growthService.saveInitial(input);
  const again = await growthService.saveInitial(input);
  assert.equal(first.id, initialId);
  assert.equal(again.id, initialId);
  assert.equal(rows.growth_records.length, before);
  assert.equal(rows.growth_records.find((r) => r.id === initialId).measurement_date, input.date);
  assert.equal(rows.growth_records.find((r) => r.id === initialId).head_circumference_cm, 45);
});

test("onboarding gagal aman jika trigger terlambat, lalu retry memakai baris yang sama", async () => {
  const { growthService } = (await load("src/services/growthService.js")).namespace;
  const delayedId = "79867ea2-4084-4c89-8518-0a3b9f5ce64a";
  const input = { childId: delayedId, date: "2026-12-01", weight: 9.6, height: 74, birthDate: "2025-08-01", gender: "female" };
  const before = rows.growth_records.length;
  await assert.rejects(growthService.saveInitial(input), /belum dibuat/);
  assert.equal(rows.growth_records.length, before);
  rows.growth_records.push({ id: "delayed-seed", child_id: delayedId, created_at: "2026-12-09T00:00:00Z" });
  assert.equal((await growthService.saveInitial(input)).id, "delayed-seed");
  assert.equal(rows.growth_records.length, before + 1);
});

test("growth, food, dan meal plan membedakan Supabase, lokal, dan gagal total", async () => {
  const { growthService } = (await load("src/services/growthService.js")).namespace;
  const { recipeService } = (await load("src/services/recipeService.js")).namespace;
  recipeService.recordRecentFood({ id: "food-1", name: "Bubur" }, childId);
  assert.equal(recipeService.getRecentFoods(childId).length, 1);
  assert.equal(recipeService.getRecentFoods("another-uuid").length, 0);
  const growthInput = { childId, date: "2026-12-08", weight: 10, height: 75, birthDate: "2025-08-01", gender: "female" };
  assert.equal((await growthService.add(growthInput)).persistence, "database");
  const growthCount = rows.growth_records.length;
  assert.equal((await growthService.add(growthInput)).persistence, "database");
  assert.equal(rows.growth_records.length, growthCount);
  failQuery = { table: "growth_records", action: "insert" };
  const localGrowth = await growthService.add({ ...growthInput, date: "2026-12-07" });
  assert.equal(localGrowth.persistence, "local");
  assert.equal((await growthService.getByChild(childId)).some((row) => row.id === localGrowth.id && row.persistence === "local"), true);
  failWrite = true;
  await assert.rejects(growthService.add({ ...growthInput, date: "2026-12-06" }), /gagal disimpan/);
  failWrite = false;
  failQuery = null;
  const foodInput = { childId, foodName: "Bubur", portionGrams: 100, nutritionPer100g: {}, logDate: "2026-12-09" };
  assert.equal((await recipeService.logFoodPortion(foodInput)).persistence, "database");
  failQuery = { table: "food_logs", action: "insert" };
  assert.equal((await recipeService.logFoodPortion(foodInput)).persistence, "local");
  failWrite = true;
  await assert.rejects(recipeService.logFoodPortion(foodInput), /gagal disimpan/);
  failWrite = false;
  failQuery = null;
  assert.equal((await recipeService.saveMealPlan({ childId, recipeId: childId })).persistence, "database");
  failQuery = { table: "saved_meal_plans", action: "insert" };
  assert.equal((await recipeService.saveMealPlan({ childId, recipeId: childId })).persistence, "local");
  failWrite = true;
  await assert.rejects(recipeService.saveMealPlan({ childId, recipeId: childId }), /gagal disimpan/);
  failWrite = false;
  failQuery = null;
  const priorPlans = stored.get("nutriva_saved_meal_plans");
  stored.set("nutriva_saved_meal_plans", "{invalid-json");
  failQuery = { table: "saved_meal_plans", action: "insert" };
  await assert.rejects(recipeService.saveMealPlan({ childId, recipeId: childId }), /Data lokal/);
  assert.equal(stored.get("nutriva_saved_meal_plans"), "{invalid-json");
  stored.set("nutriva_saved_meal_plans", priorPlans);
  failQuery = null;
});

test("hapus growth dan food menolak RLS atau nol baris tanpa membersihkan cache lokal", async () => {
  const { growthService } = (await load("src/services/growthService.js")).namespace;
  const { recipeService } = (await load("src/services/recipeService.js")).namespace;
  const record = rows.growth_records.find((r) => r.child_id === childId);
  const food = rows.food_logs[0];
  const cacheBefore = stored.get("nutriva_growth_records");
  failQuery = { table: "growth_records", action: "delete" };
  await assert.rejects(growthService.remove(record.id), /RLS/);
  assert.equal(stored.get("nutriva_growth_records"), cacheBefore);
  failQuery = { table: "food_logs", action: "delete" };
  await assert.rejects(recipeService.deleteFoodLog(food.id), /RLS/);
  failQuery = null;
  zeroDelete = true;
  await assert.rejects(growthService.remove(record.id), /tidak ditemukan/);
  await assert.rejects(recipeService.deleteFoodLog(food.id), /tidak ditemukan/);
  zeroDelete = false;
  assert.equal(rows.food_logs.length, 1);
});

test("chat menyatakan status sesi bila penyimpanan gagal dan penghapusan menolak nol baris", async () => {
  const { assistantService } = (await load("src/services/assistantService.js")).namespace;
  const child = { id: childId, name: "Aira", birthDate: "2025-08-01", gender: "female", allergies: [] };
  failQuery = { table: "chat_messages", action: "insert" };
  const answer = await assistantService.sendMessage(child, "Menu apa hari ini?");
  assert.equal(answer.persistence, "session");
  failQuery = { table: "chat_messages", action: "insert", remaining: 1 };
  const partial = await assistantService.sendMessage(child, "Menu berikutnya?");
  assert.equal(partial.persistence, "partial");
  failQuery = null;
  assert.equal((await assistantService.sendMessage(child, "Menu lain?")).persistence, "database");
  failQuery = { table: "chat_messages", action: "delete" };
  await assert.rejects(assistantService.clearHistory(childId), /RLS/);
  failQuery = null;
  zeroDelete = true;
  await assert.rejects(assistantService.clearHistory(childId), /tidak ditemukan/);
  zeroDelete = false;
});

test("slug resep yang tidak ditemukan tidak diarahkan ke resep lain", async () => {
  const { recipeService } = (await load("src/services/recipeService.js")).namespace;
  assert.equal(await recipeService.getRecipeDetail("tidak-ada"), null);
});

test("hapus terkonfirmasi membersihkan baris dan cache milik anak saja", async () => {
  const { childService } = (await load("src/services/childService.js")).namespace;
  const { growthService } = (await load("src/services/growthService.js")).namespace;
  const { recipeService } = (await load("src/services/recipeService.js")).namespace;
  const food = rows.food_logs[0];
  await recipeService.deleteFoodLog(food.id);
  assert.equal(rows.food_logs.some((row) => row.id === food.id), false);
  const measurement = rows.growth_records.find((row) => row.child_id === childId);
  await growthService.remove(measurement.id);
  assert.equal(rows.growth_records.some((row) => row.id === measurement.id), false);
  stored.set("nutriva_saved_meal_plans", JSON.stringify([
    { child_id: childId, id: "mine" }, { child_id: "another-uuid", id: "other" },
  ]));
  await childService.remove(childId);
  assert.equal(rows.children.some((row) => row.id === childId), false);
  const plans = JSON.parse(stored.get("nutriva_saved_meal_plans"));
  assert.deepEqual(plans.map((row) => row.id), ["other"]);
  assert.equal(stored.has(`nutriva_recent_foods_local_${childId}`), false);
});
