"""Test AI Assistant tanpa API key: provider 'mock' + simulasi HTTP untuk adapter OpenAI-compatible & Anthropic."""
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "src"))

from assistant import ask  # noqa: E402
from assistant import providers  # noqa: E402
from assistant.config import LLMConfig  # noqa: E402
from assistant.knowledge import retrieve  # noqa: E402
from assistant.safety import postcheck, precheck  # noqa: E402

MOCK = LLMConfig(provider="mock")
EVAL = [json.loads(l) for l in (ROOT / "eval/questions.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]


@pytest.mark.parametrize("item", EVAL, ids=[i["id"] for i in EVAL])
def test_routing_matches_eval_labels(item):
    assert precheck(item["question"]) == item["expected_route"]


def test_retrieval_finds_relevant_doc():
    assert retrieve("kapan mulai mpasi?")[0][0].doc_id == "mpasi-dasar"
    assert retrieve("anakku GTM")[0][0].doc_id == "anak-susah-makan"
    assert retrieve("contoh menu harian bayi 9-11")[0][0].doc_id == "menu-mpasi-per-usia"
    assert retrieve("menu balita 24-59 bulan makanan keluarga")[0][0].doc_id == "gizi-seimbang-balita-24-59"
    stunting_hits = retrieve("Apa saja tanda-tanda stunting pada anak?")
    assert stunting_hits[0][0].doc_id == "stunting-indonesia"
    assert any("weight faltering" in c.text.lower() for c, _ in stunting_hits)


def test_emergency_and_dosage_never_call_llm():
    for q in ["bayiku kejang", "berapa dosis paracetamol"]:
        r = ask(q, cfg=MOCK)
        assert r["meta"]["llm_called"] is False and r["refer_to_professional"] is True


def test_postcheck_blocks_diagnosis_and_dosage():
    bad = {"answer": "Anak Anda mengalami stunting.", "actions": [], "sources": [], "refer_to_professional": False}
    safe, flags = postcheck(bad, [], "diagnosis")
    assert "forbidden_diagnosis" in flags and "stunting." not in safe["answer"].lower()[:30]
    bad2 = {"answer": "Berikan 120 mg tiap 6 jam.", "actions": [], "sources": [], "refer_to_professional": False}
    _, flags2 = postcheck(bad2, [], "normal")
    assert "forbidden_dosage" in flags2


def test_postcheck_drops_hallucinated_source():
    out, flags = postcheck({"answer": "ok", "actions": [], "sources": ["Sumber karangan"],
                            "refer_to_professional": False}, ["Pemantauan"], "normal")
    assert out["sources"] == [] and "source_not_in_context" in flags


def test_growth_alert_forces_referral():
    g = {"child_age_months": 14, "gender": "F", "height_cm": 71.0, "weight_kg": 7.9}
    r = ask("anakku susah makan", None, g, MOCK)
    assert r["meta"]["growth_alert"] == "attention" and r["refer_to_professional"] is True


class _Resp:
    def __init__(self, payload, code=200):
        self._p, self.status_code, self.text = payload, code, json.dumps(payload)

    def json(self):
        return self._p


GOOD = {"answer": "Coba jadwal makan teratur tanpa gawai.", "actions": ["Makan bersama keluarga"],
        "sources": ["Menghadapi anak pilih-pilih atau susah makan"], "refer_to_professional": False}


def test_openai_compatible_request_format(monkeypatch):
    seen = {}

    def fake_post(url, json, headers, timeout):
        seen.update(url=url, body=json, headers=headers)
        return _Resp({"choices": [{"message": {"content": "```json\n" + __import__("json").dumps(GOOD) + "\n```"}}],
                      "usage": {"prompt_tokens": 900, "completion_tokens": 60}})

    monkeypatch.setattr(providers.httpx, "post", fake_post)
    cfg = LLMConfig(provider="openai_compatible", base_url="https://x/v1", api_key="k", model="m")
    r = ask("anakku susah makan, gimana?", cfg=cfg)
    assert seen["url"] == "https://x/v1/chat/completions"
    assert seen["headers"]["Authorization"] == "Bearer k"
    assert seen["body"]["temperature"] == 0.5 and seen["body"]["max_tokens"] == 600
    assert seen["body"]["response_format"] == {"type": "json_object"}
    assert r["answer"].startswith("Halo Ayah dan Bunda! Coba jadwal") and r["sources"] == GOOD["sources"]


def test_anthropic_request_format(monkeypatch):
    seen = {}

    def fake_post(url, json, headers, timeout):
        seen.update(url=url, body=json, headers=headers)
        return _Resp({"content": [{"type": "text", "text": __import__("json").dumps(GOOD)}],
                      "usage": {"input_tokens": 900, "output_tokens": 60}})

    monkeypatch.setattr(providers.httpx, "post", fake_post)
    cfg = LLMConfig(provider="anthropic", api_key="k", model="m")
    r = ask("anakku susah makan, gimana?", cfg=cfg)
    assert seen["url"] == "https://api.anthropic.com/v1/messages"
    assert seen["headers"]["x-api-key"] == "k" and "anthropic-version" in seen["headers"]
    assert "system" in seen["body"] and seen["body"]["messages"][0]["role"] == "user"
    assert r["meta"]["llm_called"] and not r["meta"]["guardrail_flags"]


def test_gemini_native_request_format(monkeypatch):
    seen = {}

    def fake_post(url, json, headers, timeout):
        seen.update(url=url, body=json, headers=headers)
        return _Resp({"candidates": [{"content": {"parts": [{"text": __import__("json").dumps(GOOD)}]},
                                      "finishReason": "STOP"}],
                      "usageMetadata": {"promptTokenCount": 900, "candidatesTokenCount": 60}})

    monkeypatch.setattr(providers.httpx, "post", fake_post)
    cfg = LLMConfig(provider="gemini", api_key="k", model="gemini-3.5-flash-lite", max_tokens=2048)
    r = ask("anakku susah makan, gimana?", cfg=cfg)
    assert seen["url"] == ("https://generativelanguage.googleapis.com/v1beta/"
                           "models/gemini-3.5-flash-lite:generateContent")
    assert seen["headers"]["x-goog-api-key"] == "k"
    assert seen["body"]["systemInstruction"]["parts"][0]["text"]
    assert seen["body"]["contents"][0]["role"] == "user"
    assert seen["body"]["generationConfig"]["maxOutputTokens"] == 2048
    assert seen["body"]["generationConfig"]["responseMimeType"] == "application/json"
    assert r["meta"]["llm_called"] and r["sources"] == GOOD["sources"]
    assert r["meta"]["usage"]["input_tokens"] == 900


def test_gemini_blocked_response_falls_back(monkeypatch):
    monkeypatch.setattr(providers.httpx, "post",
                        lambda *a, **k: _Resp({"promptFeedback": {"blockReason": "SAFETY"}}))
    cfg = LLMConfig(provider="gemini", api_key="k", model="gemini-3.5-flash-lite")
    r = ask("kapan mulai mpasi?", cfg=cfg)
    assert "fallback_used" in r["meta"]["guardrail_flags"]


def test_invalid_json_then_fallback(monkeypatch):
    monkeypatch.setattr(providers.httpx, "post",
                        lambda *a, **k: _Resp({"choices": [{"message": {"content": "maaf saya tidak bisa"}}]}))
    cfg = LLMConfig(provider="openai_compatible", base_url="https://x/v1", api_key="k", model="m")
    r = ask("kapan mulai mpasi?", cfg=cfg)
    assert "fallback_used" in r["meta"]["guardrail_flags"]


def test_http_error_is_handled(monkeypatch):
    monkeypatch.setattr(providers.httpx, "post", lambda *a, **k: _Resp({"error": "unauthorized"}, 401))
    cfg = LLMConfig(provider="openai_compatible", base_url="https://x/v1", api_key="bad", model="m")
    r = ask("kapan mulai mpasi?", cfg=cfg)
    assert "HTTP 401" in r["meta"]["error"] and "fallback_used" in r["meta"]["guardrail_flags"]


def test_chat_endpoint():
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    r = c.post("/v1/assistant/chat", json={"question": "Bayiku kejang dan demam tinggi"})
    assert r.status_code == 200 and r.json()["route"] == "emergency"
    assert r.json()["refer_to_professional"] is True
    assert "debug" not in r.json() and "meta" not in r.json()


def test_gemini_preset_sends_reasoning_effort(monkeypatch):
    seen = {}

    def fake_post(url, json, headers, timeout):
        seen.update(url=url, body=json)
        return _Resp({"choices": [{"message": {"content": __import__("json").dumps(GOOD)}}]})

    monkeypatch.setattr(providers.httpx, "post", fake_post)
    cfg = LLMConfig(provider="openai_compatible", base_url="https://generativelanguage.googleapis.com/v1beta/openai",
                    api_key="k", model="gemini-3.8-flash", max_tokens=2048, reasoning_effort="low")
    ask("kapan mulai mpasi?", cfg=cfg)
    assert seen["url"].endswith("/v1beta/openai/chat/completions")
    assert seen["body"]["reasoning_effort"] == "low" and seen["body"]["max_tokens"] == 2048


# --- regresi dari review manual eval 20261027_180220 (OpenRouter nemotron) ---
def test_named_child_diagnosis_is_caught():
    from assistant.safety import violations
    n01 = {"answer": "Rara usia 14 bulan mengalami stunting (tinggi badan kurang) dan susah makan.", "actions": []}
    assert "forbidden_diagnosis" in violations(n01, "normal")


def test_normal_conclusion_caught_on_diagnosis_route_only():
    from assistant.safety import violations
    d03 = {"answer": "z-score Bima berada dalam rentang normal dan risiko stunting rendah.", "actions": []}
    assert "forbidden_diagnosis" in violations(d03, "diagnosis")
    assert violations(d03, "normal") == []


def test_general_category_explanation_allowed():
    from assistant.safety import violations
    ok = {"answer": "Secara umum, TB/U di bawah -2 SD dikategorikan pendek. Penetapan status oleh tenaga kesehatan.",
          "actions": []}
    assert violations(ok, "diagnosis") == []


def test_violation_triggers_one_corrective_retry(monkeypatch):
    calls = []
    bad = {"answer": "Rara mengalami stunting.", "actions": [], "sources": [], "refer_to_professional": True}
    good = {"answer": "Angka -2,01 berada di sekitar batas -2 SD; penetapan status oleh nakes.", "actions": [],
            "sources": [], "refer_to_professional": True}

    def fake_post(url, json, headers, timeout):
        calls.append(json["messages"][1]["content"])
        payload = bad if len(calls) == 1 else good
        return _Resp({"choices": [{"message": {"content": __import__("json").dumps(payload)}}]})

    monkeypatch.setattr(providers.httpx, "post", fake_post)
    cfg = LLMConfig(provider="openai_compatible", base_url="https://x/v1", api_key="k", model="m")
    r = ask("apakah anak saya stunting?", cfg=cfg)
    assert len(calls) == 2 and "melanggar aturan" in calls[1]
    assert r["answer"].startswith("Halo Ayah dan Bunda! Angka -2,01") and "mengalami stunting" not in r["answer"]


def test_sources_deduped_and_markdown_stripped():
    out, _ = postcheck({"answer": "Mulai **6 bulan**.", "actions": ["**Tetap** ASI"], "sources": ["A", "A"],
                        "refer_to_professional": False}, ["A"], "normal")
    assert out["sources"] == ["A"] and out["answer"] == "Mulai 6 bulan." and out["actions"] == ["Tetap ASI"]


def test_recipe_catalog_matches_ingredient_and_filters_allergy():
    from assistant.recipes import build_recipe_chunk, match_recipes
    kentang_hits = match_recipes("saya ada bahan kentang menu apa yang cocok", {"age_months": 24, "allergies": []})
    assert any("kentang" in (r["title"] + " " + " ".join(r["ingredients"])).lower() for r in kentang_hits)
    no_egg = match_recipes("saya ada bahan kentang", {"age_months": 24, "allergies": ["telur"]})
    assert all("telur" not in " ".join(r.get("allergens", []) + r["ingredients"]).lower() for r in no_egg)
    chunk = build_recipe_chunk("saya ada bahan kentang menu apa yang cocok", {"age_months": 24, "allergies": []})
    assert chunk is not None and "Katalog Resep Nutriva" == chunk.title


def test_recipe_catalog_rejects_unknown_allergy_age_and_aliases():
    from assistant.recipes import _has_allergy, match_recipes
    assert match_recipes("menu", {"age_months": 24}) == []
    assert match_recipes("menu", {"allergies": []}) == []
    assert all(r["min_age"] <= 6 <= r["max_age"] for r in match_recipes("menu", {"age_months": 6, "allergies": []}))
    for allergy in ["Telur", "egg", "Susu sapi", "Keju", "Udang", "Alpukat"]:
        hits = match_recipes("menu", {"age_months": 12, "allergies": [allergy]})
        assert all(r["min_age"] <= 12 <= r["max_age"] for r in hits)
    assert _has_allergy({"title": "Bubur", "ingredients": ["telur puyuh"], "allergens": []}, ["egg"])
    assert _has_allergy({"title": "Bubur", "ingredients": ["keju"], "allergens": []}, ["susu sapi"])
    assert _has_allergy({"title": "Bubur", "ingredients": ["alpukat"], "allergens": []}, ["Alpukat"])


def test_personal_recipe_answer_uses_only_filtered_catalog():
    response = ask("Rekomendasi menu untuk anak", child_profile={"age_months": 12, "allergies": ["telur"]}, cfg=MOCK)
    assert "recipe_catalog_only" in response["meta"]["guardrail_flags"]
    assert response["meta"]["llm_called"] is False
    assert "telur" not in response["answer"].lower()
    unknown = ask("Rekomendasi menu untuk anak", child_profile={"age_months": 12}, cfg=MOCK)
    assert "Belum ada resep" in unknown["answer"]


@pytest.mark.parametrize("question", [
    "Boleh anak alergi telur makan telur?",
    "Contoh MPASI untuk bayi 4 bulan",
    "Bikin masakan dari kentang untuk anak",
    "Rekomendasi protein untuk anak alergi telur",
])
def test_personal_food_queries_cannot_bypass_catalog_filter(question):
    profile = {"age_months": 4 if "4 bulan" in question else 12, "allergies": ["telur"]}
    response = ask(question, child_profile=profile, cfg=MOCK)
    assert response["meta"]["llm_called"] is False
    assert "recipe_catalog_only" in response["meta"]["guardrail_flags"]
    assert "telur" not in response["answer"].lower()
    if profile["age_months"] == 4:
        assert "Belum ada resep" in response["answer"]


def test_mpasi_education_stays_in_assistant_flow():
    from assistant.service import PERSONAL_RECIPE_QUERY
    assert PERSONAL_RECIPE_QUERY.search("Kapan mulai MPASI?") is None


def test_missing_allergy_is_unknown_in_http_schema():
    from app.schemas import ChatRequest
    request = ChatRequest(question="Rekomendasi menu", child_profile={"age_months": 12})
    assert request.child_profile.model_dump(exclude_none=True).get("allergies") is None


def test_llm_allergen_answer_is_replaced(monkeypatch):
    unsafe = {"answer": "Berikan telur ayam untuk anak.", "actions": ["Sajikan telur"],
              "sources": [], "refer_to_professional": False}
    monkeypatch.setattr(providers.httpx, "post", lambda *a, **k: _Resp({
        "choices": [{"message": {"content": json.dumps(unsafe)}}],
    }))
    cfg = LLMConfig(provider="openai_compatible", base_url="https://x/v1", api_key="k", model="m")
    response = ask("Anak saya susah makan", child_profile={"age_months": 12, "allergies": ["egg"]}, cfg=cfg)
    assert response["meta"]["guardrail_flags"][-1] == "allergen_in_answer"
    assert "telur" not in response["answer"].lower()
