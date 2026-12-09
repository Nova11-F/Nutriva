import { getAgeInMonths } from "./formatDate";

const ALLERGEN_TERMS = {
  telur: ["telur", "egg", "puyuh"],
  susu: ["susu", "milk", "dairy", "keju", "cheese", "yoghurt", "yogurt", "mentega", "butter", "ub"],
  kacang: ["kacang", "peanut", "nut", "almond", "mete"],
  ikan: ["ikan", "fish", "salmon", "tuna", "lele", "kembung", "tongkol", "tenggiri", "patin", "nila"],
  seafood: ["udang", "shrimp", "prawn", "krustasea", "seafood", "kepiting", "rajungan", "lobster"],
  gandum: ["gandum", "gluten", "wheat", "terigu", "roti", "mie", "mi", "pasta"],
  kedelai: ["kedelai", "soy", "soya", "tahu", "tempe", "kecap"],
  wijen: ["wijen", "sesame"],
  moluska: ["moluska", "kerang", "tiram", "cumi", "sotong"],
};

function normalize(value) {
  return String(value || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function hasTerm(text, term) {
  return (` ${text} `).includes(` ${normalize(term)} `);
}

function ingredientText(ingredient) {
  if (typeof ingredient === "string") return ingredient;
  return ingredient?.name || ingredient?.text || "";
}

function ageRange(recipe) {
  const min = Number(recipe.min_age_months ?? recipe.minAgeMonths);
  const max = Number(recipe.max_age_months ?? recipe.maxAgeMonths);
  if (Number.isFinite(min) && Number.isFinite(max)) return { min, max };
  const label = recipe.age || "";
  const numbers = label.match(/\d+/g)?.map(Number) || [];
  if (numbers.length === 2) return { min: numbers[0], max: numbers[1] };
  if (numbers.length === 1 && label.includes("+")) return { min: numbers[0], max: 59 };
  return null;
}

export function childAllergies(child) {
  const value = child?.allergies ?? child?.avoidedFoods ?? child?.avoided_foods;
  return Array.isArray(value) ? value.filter(Boolean) : null;
}

/** Personal recommendations require a known age and enough ingredient data to check every allergy. */
export function recipeSuitability(recipe, child) {
  const age = child?.birthDate ? getAgeInMonths(child.birthDate) : null;
  const range = ageRange(recipe);
  if (!Number.isFinite(age) || !range || age < range.min || age > range.max) {
    return { suitable: false, reason: "age" };
  }
  const allergies = childAllergies(child);
  if (!allergies) return { suitable: false, reason: "allergy_unknown" };
  if (allergies.length === 0) return { suitable: true };

  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients.map(ingredientText).filter(Boolean) : [];
  if (ingredients.length === 0) return { suitable: false, reason: "ingredients_unknown" };
  const ingredientNames = ingredients.map(normalize);
  if (ingredientNames.some((name) => /^(kaldu|tepung|saus|saos)( |$)/.test(name) && name.split(" ").length < 3)) {
    return { suitable: false, reason: "ingredients_unknown" };
  }
  const haystack = [recipe.title, ...ingredients, ...(recipe.allergen_tags || recipe.allergenTags || []),
    ...(recipe.instructions || []).map((step) => typeof step === "string" ? step : step?.text || "")]
    .map(normalize);
  for (const allergy of allergies) {
    const parts = String(allergy).split(/[,/;&]|\bdan\b/i).map(normalize).filter(Boolean);
    if (parts.length === 0) return { suitable: false, reason: "allergy_unknown" };
    for (const part of parts) {
      const groups = Object.values(ALLERGEN_TERMS).filter((aliases) =>
        aliases.some((alias) => hasTerm(part, alias)));
      const aliases = groups.length ? groups.flat() : [part];
      if (haystack.some((text) => aliases.some((alias) => hasTerm(text, alias)))) {
        return { suitable: false, reason: "allergen" };
      }
    }
  }
  return { suitable: true };
}

export function suitableRecipes(recipes, child) {
  return recipes.filter((recipe) => recipeSuitability(recipe, child).suitable);
}
