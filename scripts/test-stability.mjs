import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const store = new Map();
let failWrite = false;
const localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => {
    if (failWrite) throw new Error("quota");
    store.set(key, value);
  },
};
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : ["2026-12-09T05:00:00Z"])); }
}
const context = vm.createContext({ console, localStorage, Date: FixedDate, Number, String });
const modules = new Map();
async function load(path) {
  if (modules.has(path)) return modules.get(path);
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const mod = new vm.SourceTextModule(source, { context, identifier: path });
  modules.set(path, mod);
  await mod.link((specifier) => {
    if (specifier === "./formatDate") return load("src/utils/formatDate.js");
    throw new Error(`Unknown import ${specifier}`);
  });
  await mod.evaluate();
  return mod;
}

const { recipeSuitability, suitableRecipes } = (await load("src/utils/recipeSafety.js")).namespace;
const { activeMealPlan, mealChecklistKey } = (await load("src/utils/mealSchedule.js")).namespace;
const { localDateISO, getAgeInMonths } = (await load("src/utils/formatDate.js")).namespace;
const { readNotificationPrefs, writeNotificationPrefs } = (await load("src/utils/notificationPrefs.js")).namespace;

test("alergi tunggal, ganda, manual, alias, dan data tidak lengkap", () => {
  const base = { birthDate: "2026-05-01", allergies: ["Telur"] };
  const recipe = (ingredients, extra = {}) => ({ min_age_months: 6, max_age_months: 11, ingredients, title: "Bubur", ...extra });
  assert.equal(recipeSuitability(recipe(["Telur puyuh", "Beras"]), base).suitable, false);
  assert.equal(recipeSuitability(recipe(["Egg", "Beras"]), base).suitable, false);
  assert.equal(recipeSuitability(recipe(["Beras", "Wortel"]), { ...base, allergies: ["Telur", "Alpukat"] }).suitable, true);
  assert.equal(recipeSuitability(recipe(["Beras", "Alpukat"]), { ...base, allergies: ["Telur", "Alpukat"] }).suitable, false);
  assert.equal(recipeSuitability(recipe(["Beras", "Alpukat"]), { ...base, allergies: ["Susu sapi dan Alpukat"] }).suitable, false);
  assert.equal(recipeSuitability(recipe(["Beras"], { allergen_tags: ["Susu"] }), { ...base, allergies: ["Keju"] }).suitable, false);
  assert.equal(recipeSuitability(recipe([]), base).reason, "ingredients_unknown");
  assert.equal(recipeSuitability(recipe(["Kaldu", "Wortel"]), base).reason, "ingredients_unknown");
  assert.equal(recipeSuitability(recipe(["Beras"]), { ...base, allergies: null }).reason, "allergy_unknown");
  assert.equal(recipeSuitability(recipe(["Beras"], { min_age_months: 12 }), base).reason, "age");
  assert.equal(suitableRecipes([recipe(["Egg"]), recipe(["Beras"])], base).length, 1);
  assert.equal(suitableRecipes([recipe(["Egg"]), recipe(["Beras"])], { ...base, allergies: ["Beras"] }).length, 1);
  assert.equal(suitableRecipes([recipe(["Egg"])], base).length, 0);
});

test("jadwal harian dan mingguan hanya aktif pada tanggal serta hari yang benar", () => {
  const daily = { id: "one", planned_date: "2026-12-07", input_preferences: { period: "day", sessions: [{ menu: "A" }] } };
  const weekly = { id: "two", planned_date: "2026-12-07", input_preferences: { period: "week", activeDays: ["Rabu"], sessions: [{ menu: "B" }] } };
  assert.equal(activeMealPlan([daily, weekly], "2026-12-07", 1).id, "one");
  assert.equal(activeMealPlan([daily, weekly], "2026-12-09", 3).id, "two");
  assert.equal(activeMealPlan([daily, weekly], "2026-12-10", 4), null);
  assert.notEqual(mealChecklistKey("child-a", "2026-12-09", "two"), mealChecklistKey("child-b", "2026-12-09", "two"));
  assert.notEqual(mealChecklistKey("child-a", "2026-12-09", "two"), mealChecklistKey("child-a", "2026-12-10", "two"));
  assert.notEqual(mealChecklistKey("child-a", "2026-12-09", "two"), mealChecklistKey("child-a", "2026-12-09", "three"));
});

test("tanggal kalender WIB, WITA, WIT, pergantian bulan/tahun dan usia genap", () => {
  const original = process.env.TZ;
  try {
    for (const zone of ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"]) {
      process.env.TZ = zone;
      assert.equal(localDateISO(new Date("2026-12-31T17:00:00Z")), "2027-01-01");
      assert.equal(localDateISO(new Date("2026-01-31T17:00:00Z")), "2026-02-01");
    }
    assert.equal(getAgeInMonths("2026-01-15", "2026-02-14"), 0);
    assert.equal(getAgeInMonths("2026-01-15", "2026-02-15"), 1);
    assert.equal(getAgeInMonths("2026-12-31", "2027-01-01"), 0);
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("preferensi lokal terisolasi pada akun dan kegagalan storage tidak tersembunyi", () => {
  writeNotificationPrefs("a", { meal: true, weight: false, tips: false });
  assert.equal(readNotificationPrefs("a").meal, true);
  assert.equal(readNotificationPrefs("b").meal, false);
  failWrite = true;
  assert.throws(() => writeNotificationPrefs("a", { meal: false }), /quota/);
  assert.equal(readNotificationPrefs("a").meal, true);
  failWrite = false;
});
