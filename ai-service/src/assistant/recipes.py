"""Pencocokan katalog 34 resep MPASI & balita Nutriva untuk konteks Asisten AI."""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from .knowledge import Chunk

CATALOG_PATH = Path(__file__).resolve().with_name("recipes_catalog.json")

_TRIGGER_RE = re.compile(
    r"\b(menu|resep|masak|masakan|olahan|bikin|buat|lauk|camilan|selingan|sarapan|makan\s+(siang|malam)|"
    r"bahan|kentang|daging|sapi|ayam|hati|ati|ikan|lele|kembung|tuna|patin|salmon|tongkol|tenggiri|nila|"
    r"udang|telur|puyuh|tahu|tempe|kacang|sayur|bayam|wortel|brokoli|buncis|kangkung|labu|jagung|"
    r"singkong|ubi|nasi|bubur|nugget|pepes|sup|soto|mie|mi|roti|keju|santan|pisang|pepaya|alpukat|soun)\b",
    re.I,
)

_STOP_TOKENS = {
    "saya", "aku", "kami", "kita", "ada", "punya", "bahan", "menu", "resep", "apa", "yang", "cocok",
    "untuk", "buat", "bikin", "masak", "masakan", "olahan", "berikan", "kasih", "rekomendasi", "saran",
    "anak", "bayi", "balita", "batita", "usia", "umur", "bulan", "tahun", "hari", "ini", "besok", "makan",
    "makanan", "mpasi", "dengan", "dan", "atau", "dari", "kalau", "jika", "bisa", "boleh", "suka", "enaknya",
}

_ALIASES = {
    "ati": "hati",
    "mi": "mie",
    "wortelnya": "wortel",
    "kentangnya": "kentang",
    "telurnya": "telur",
    "ikannya": "ikan",
    "ayamnya": "ayam",
    "dagingnya": "daging",
    "tahunya": "tahu",
    "tempenya": "tempe",
}


@lru_cache(maxsize=1)
def load_recipes() -> list[dict]:
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def is_recipe_query(question: str) -> bool:
    return bool(_TRIGGER_RE.search(question or ""))


def has_specific_ingredient(question: str) -> bool:
    """True bila pertanyaan menyebut bahan masakan/lauk spesifik (bukan sekadar tanya menu/usia umum)."""
    return len(_tokens(question)) > 0


def _tokens(text: str) -> list[str]:
    raw = re.findall(r"[a-z]+", (text or "").lower())
    out = []
    for t in raw:
        t = _ALIASES.get(t, t)
        if len(t) >= 2 and t not in _STOP_TOKENS and t not in out:
            out.append(t)
    return out


def _has_allergy(recipe: dict, allergies: list[str]) -> bool:
    if not allergies:
        return False
    hay = " " + re.sub(r"[^a-z0-9]+", " ", " ".join(recipe.get("allergens", []) + recipe.get("ingredients", []) + [recipe["title"]]).lower()) + " "
    groups = {
        "telur": ["telur", "egg", "puyuh"],
        "susu": ["susu", "milk", "dairy", "keju", "yoghurt", "yogurt", "mentega", "butter", "ub"],
        "kacang": ["kacang", "peanut", "almond", "mete"],
        "ikan": ["ikan", "fish", "salmon", "tuna", "lele", "patin", "tongkol", "tenggiri"],
        "seafood": ["seafood", "udang", "shrimp", "prawn", "kepiting", "lobster", "rajungan"],
        "gandum": ["gandum", "wheat", "gluten", "terigu", "roti", "mie", "pasta"],
        "kedelai": ["kedelai", "soy", "tahu", "tempe", "kecap"],
        "wijen": ["wijen", "sesame"],
        "moluska": ["moluska", "kerang", "tiram", "cumi", "sotong"],
    }
    for a in allergies:
        parts = [re.sub(r"[^a-z0-9]+", " ", part.lower()).strip()
                 for part in re.split(r"[,/;&]|\bdan\b", str(a), flags=re.I)]
        parts = [part for part in parts if part]
        if not parts:
            return True
        for term in parts:
            aliases = [alias for values in groups.values()
                       if any(f" {item} " in f" {term} " for item in values)
                       for alias in values] or [term]
            if any(f" {alias} " in hay for alias in aliases):
                return True
    return False


def mentions_allergen(text: str, allergies: list[str]) -> bool:
    """Conservative final check for personal answers, including LLM and fallback text."""
    return _has_allergy({"title": text, "ingredients": [], "allergens": []}, allergies)


def match_recipes(question: str, child_profile: dict | None = None, limit: int = 4) -> list[dict]:
    """Cari maksimal `limit` resep Nutriva paling cocok dgn bahan di pertanyaan, usia anak, & alergi."""
    prof = child_profile or {}
    age = prof.get("age_months")
    allergies = prof.get("allergies")
    if isinstance(age, bool) or not isinstance(age, int) or not isinstance(allergies, list):
        return []
    prefs = [str(p).lower() for p in (prof.get("food_preferences") or [])]
    q_toks = _tokens(question)

    scored = []
    for idx, r in enumerate(load_recipes()):
        if not (r["min_age"] <= age <= r["max_age"]):
            continue
        if allergies and (not r.get("ingredients") or any(re.match(r"^(kaldu|tepung|saus|saos)$", str(ing).lower().strip()) for ing in r["ingredients"])):
            continue
        if _has_allergy(r, allergies):
            continue
        hay = (r["title"] + " " + " ".join(r.get("ingredients", []))).lower()
        ing_hits = sum(1 for t in q_toks if t in hay)

        age_score = 6

        pref_hits = sum(1 for p in prefs if p and p in hay)
        # Variasi urutan deterministik berbasis teks pertanyaan agar pertanyaan umum tidak selalu berurutan sama
        jitter = ((idx * 7 + len(question or "")) % 5) * 0.01 if ing_hits == 0 else 0.0
        total = ing_hits * 15 + age_score + pref_hits * 3 + jitter
        scored.append((ing_hits, age_score, total, r))

    scored.sort(key=lambda x: (x[0] > 0, x[2]), reverse=True)

    # Jika user menyebut bahan spesifik yg cocok di katalog, prioritaskan resep yg mengandung bahan tsb
    specific = [item for item in scored if item[0] > 0]
    chosen = specific[:limit] if specific else scored[:limit]
    if specific and len(chosen) < 3:
        seen_slugs = {c[3]["slug"] for c in chosen}
        for item in scored:
            if item[3]["slug"] not in seen_slugs and item[1] >= 6:
                chosen.append(item)
                seen_slugs.add(item[3]["slug"])
                if len(chosen) >= 3:
                    break
    return [c[3] for c in chosen]


def build_recipe_chunk(question: str, child_profile: dict | None = None, limit: int = 4) -> Chunk | None:
    if not is_recipe_query(question):
        return None
    matches = match_recipes(question, child_profile, limit=limit)
    if not matches:
        return None
    age = (child_profile or {}).get("age_months")
    lines = ["Resep yang tersedia di halaman Nutrisi Nutriva yang relevan:"]
    for r in matches:
        ings = ", ".join(r["ingredients"][:7])
        age_note = f"usia {r['min_age']}-{r['max_age']} bulan"
        lines.append(f"- {r['title']} ({age_note}, kategori hemat/biaya {r['budget']}; bahan: {ings})")
    return Chunk(
        doc_id="katalog-resep-nutriva",
        title="Katalog Resep Nutriva",
        source="Database Resep MPASI & Balita Nutriva (halaman Nutrisi)",
        status="APP_CATALOG",
        text="\n".join(lines),
        topics="resep, menu, bahan masakan",
        url="",
    )
