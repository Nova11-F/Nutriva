import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const childId = "b2c57df0-ffeb-4d69-b102-ed9462703c1e";
const userId = "73f806c5-e2da-4142-9aeb-8e326696528e";
const rows = { children: [], growth_records: [] };
const stored = new Map();
const localStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, value),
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
    single: () => Promise.resolve(run(true)),
    maybeSingle: () => Promise.resolve(run(true)),
    then: (resolve, reject) => Promise.resolve(run(false)).then(resolve, reject),
  };
  function run(single) {
    if (action === "insert") {
      const row = { ...payload, id: childId };
      rows[table].push(row);
      return { data: single ? row : [row], error: null };
    }
    if (action === "update") {
      const row = rows[table].find(predicate);
      if (row) Object.assign(row, payload);
      return { data: single ? row ?? null : row ? [row] : [], error: null };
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
  this.setExport("supabase", { from: query });
}, { context });
const whoModule = new vm.SyntheticModule(["ageInMonthsAt", "assessMeasurement", "toApiGender"], function () {
  this.setExport("ageInMonthsAt", () => 12);
  this.setExport("assessMeasurement", () => ({}));
  this.setExport("toApiGender", (g) => (g === "male" ? "M" : "F"));
}, { context });
const aiClientModule = new vm.SyntheticModule(["aiClient"], function () {
  this.setExport("aiClient", {});
}, { context });
const chatMessagesModule = new vm.SyntheticModule(["fakeReplies", "fallbackReply"], function () {
  this.setExport("fakeReplies", {});
  this.setExport("fallbackReply", "");
}, { context });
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
