"""Isolated allergy/age tests for the AI catalog without runtime dependencies."""
import importlib.util
import sys
import types
from pathlib import Path

root = Path(__file__).resolve().parents[1]
assistant = types.ModuleType("assistant")
assistant.__path__ = [str(root / "ai-service" / "src" / "assistant")]
knowledge = types.ModuleType("assistant.knowledge")
knowledge.Chunk = type("Chunk", (), {})
knowledge.retrieve = lambda *args, **kwargs: []
sys.modules["assistant"] = assistant
sys.modules["assistant.knowledge"] = knowledge
path = root / "ai-service" / "src" / "assistant" / "recipes.py"
spec = importlib.util.spec_from_file_location("assistant.recipes", path)
recipes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(recipes)

assert recipes.match_recipes("menu", {"age_months": 12}) == []
assert recipes.match_recipes("menu", {"allergies": []}) == []
for month in (6, 9, 12, 24, 59):
    matches = recipes.match_recipes("menu kentang", {"age_months": month, "allergies": []})
    assert all(r["min_age"] <= month <= r["max_age"] for r in matches)
assert recipes._has_allergy({"title": "Bubur", "ingredients": ["telur puyuh"], "allergens": []}, ["egg"])
assert recipes._has_allergy({"title": "Bubur", "ingredients": ["keju"], "allergens": []}, ["susu sapi"])
assert recipes._has_allergy({"title": "Bubur", "ingredients": ["alpukat"], "allergens": []}, ["Alpukat"])
assert recipes._has_allergy({"title": "Bubur", "ingredients": ["alpukat"], "allergens": []}, ["Susu sapi dan Alpukat"])
assert recipes.match_recipes("menu", {"age_months": 12, "allergies": ["telur", "susu"]})

config = types.ModuleType("assistant.config")
config.ROOT = root / "ai-service"
config.LLMConfig = type("LLMConfig", (), {})
prompts = types.ModuleType("assistant.prompts")
prompts.PROMPT_VERSION = "test"
prompts.SYSTEM_PROMPT = ""
prompts.build_user_message = lambda *args: ""
providers = types.ModuleType("assistant.providers")
providers.LLMError = RuntimeError
providers.complete = lambda *args: (_ for _ in ()).throw(AssertionError("LLM should not be called"))
safety = types.ModuleType("assistant.safety")
safety.DOSAGE_TEMPLATE = {}
safety.EMERGENCY_TEMPLATE = {}
safety.precheck = lambda question: "normal"
safety.postcheck = lambda response, *args: (response, [])
safety.violations = lambda *args: []
for name, module in {"config": config, "prompts": prompts, "providers": providers, "safety": safety}.items():
    sys.modules[f"assistant.{name}"] = module
service_path = root / "ai-service" / "src" / "assistant" / "service.py"
service_spec = importlib.util.spec_from_file_location("assistant.service", service_path)
service = importlib.util.module_from_spec(service_spec)
service_spec.loader.exec_module(service)
cfg = types.SimpleNamespace(provider="mock", model="test", top_k=4)
response = service.ask("Rekomendasi menu anak", {"age_months": 12, "allergies": ["telur"]}, cfg=cfg)
assert response["meta"]["guardrail_flags"] == ["recipe_catalog_only"]
assert not response["meta"]["llm_called"]
assert "telur" not in response["answer"].lower()
unknown = service.ask("Rekomendasi menu anak", {"age_months": 12}, cfg=cfg)
assert "Belum ada resep" in unknown["answer"]
print("OK: AI recipe age, allergy aliases, manual allergy, unknown profile, and assistant response")
