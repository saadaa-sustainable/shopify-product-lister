"""
AI-assisted enrichment for product listings.

Two public functions:
  - suggest_category(title) -> str   e.g. "T-shirts", "Hoodies", "Pants"
  - suggest_tags(title)     -> list  e.g. ["Women", "Women Topwear", "Product Lister Claude Listing"]

Both use Anthropic's Claude (Haiku 4.5) when ANTHROPIC_API_KEY is set, and fall
back to deterministic rule-based logic otherwise. Results are cached per-title
for the lifetime of the Python process to avoid redundant API calls.
"""

from __future__ import annotations

import os
import re
from functools import lru_cache
from typing import Optional

try:
    import anthropic
except ImportError:  # pragma: no cover
    anthropic = None


# Always-applied tag (marks products as created by this tool)
DEFAULT_TOOL_TAG = "Product Lister Claude Listing"

# Topwear/bottomwear keyword hints (used by the rule-based fallback)
_TOPWEAR_KEYWORDS = {
    "t-shirt", "tshirt", "tee", "polo", "shirt", "top", "camisole", "tank",
    "blouse", "hoodie", "sweatshirt", "sweater", "jacket", "kurta", "kurti",
    "crop", "jersey", "henley", "cardigan", "vest",
}
_BOTTOMWEAR_KEYWORDS = {
    "pant", "pants", "trouser", "trousers", "jeans", "shorts", "skirt",
    "palazzo", "joggers", "legging", "leggings", "dhoti", "salwar",
    "culotte", "culottes", "churidar",
}


# ---------------------------------------------------------------------------
# Anthropic client setup
# ---------------------------------------------------------------------------

def _client() -> Optional["anthropic.Anthropic"]:
    if anthropic is None:
        return None
    key = os.getenv("ANTHROPIC_API_KEY", "").strip()
    if not key:
        return None
    return anthropic.Anthropic(api_key=key)


_AI_MODEL = "claude-haiku-4-5"


# ---------------------------------------------------------------------------
# Rule-based helpers (used as fallback and to reinforce AI output)
# ---------------------------------------------------------------------------

def _has_word(text: str, word: str) -> bool:
    """Case-insensitive word-boundary match — 'women' does NOT match 'menwomen'."""
    return bool(re.search(rf"\b{re.escape(word)}\b", text, re.IGNORECASE))


def _gender_tag(title: str) -> Optional[str]:
    """Return 'Women', 'Men', 'Unisex', or None based on title keywords."""
    low = title.lower()
    has_women = _has_word(low, "women") or _has_word(low, "woman")
    has_men = _has_word(low, "men") or _has_word(low, "man")
    has_unisex = _has_word(low, "unisex")

    if has_unisex:
        return "Unisex"
    # "Women" contains "men" — word-boundary matcher already handles that,
    # but defend explicitly: only treat as Men when Women isn't present.
    if has_women:
        return "Women"
    if has_men:
        return "Men"
    return None


def _wear_type_rule(title: str) -> Optional[str]:
    """Rule-based topwear/bottomwear detection from title keywords."""
    low = title.lower()
    tokens = set(re.findall(r"[a-z]+", low))
    # Multi-word tokens like "t-shirt" — check substring match too.
    for kw in _TOPWEAR_KEYWORDS:
        if kw in low or kw in tokens:
            return "Topwear"
    for kw in _BOTTOMWEAR_KEYWORDS:
        if kw in low or kw in tokens:
            return "Bottomwear"
    return None


def _category_rule(title: str) -> Optional[str]:
    """Rule-based rough category guess."""
    low = title.lower()
    if any(kw in low for kw in ("t-shirt", "tshirt", "tee")):
        return "T-shirts"
    if "polo" in low:
        return "Polo Shirts"
    if any(kw in low for kw in ("hoodie", "sweatshirt")):
        return "Hoodies & Sweatshirts"
    if "shirt" in low:
        return "Shirts"
    if any(kw in low for kw in ("top", "camisole", "tank", "blouse")):
        return "Tops"
    if any(kw in low for kw in ("pant", "trouser")):
        return "Pants"
    if "jeans" in low:
        return "Jeans"
    if "short" in low:
        return "Shorts"
    if "skirt" in low:
        return "Skirts"
    if any(kw in low for kw in ("palazzo", "culotte")):
        return "Pants"
    if "dress" in low:
        return "Dresses"
    if any(kw in low for kw in ("kurta", "kurti")):
        return "Tunics"
    return None


# ---------------------------------------------------------------------------
# AI calls
# ---------------------------------------------------------------------------

_SYSTEM_ENRICH = """You are a product catalog assistant for a fashion brand.
Given a product title, reply with EXACTLY ONE line of compact JSON (no
markdown, no commentary) with the keys:

  category      — a concise Shopify-style category, e.g. "T-shirts",
                  "Polo Shirts", "Hoodies & Sweatshirts", "Pants", "Shorts",
                  "Tops", "Skirts", "Dresses", "Tunics"
  wear_type     — either "Topwear" or "Bottomwear"
  gender        — one of "Men", "Women", "Unisex", or "" when unclear

Use prior knowledge of apparel. Prefer common plural category labels.
"""


@lru_cache(maxsize=512)
def _ai_enrich(title: str) -> dict:
    """Return {'category','wear_type','gender'} using Claude Haiku, or {} on failure."""
    c = _client()
    if c is None:
        return {}
    try:
        msg = c.messages.create(
            model=_AI_MODEL,
            max_tokens=120,
            system=_SYSTEM_ENRICH,
            messages=[{"role": "user", "content": f"Product title: {title}"}],
        )
        text = (msg.content[0].text or "").strip()
        # Extract first JSON object in the response
        m = re.search(r"\{[^{}]*\}", text, re.DOTALL)
        if not m:
            return {}
        import json as _json
        data = _json.loads(m.group(0))
        return {
            "category":  str(data.get("category") or "").strip(),
            "wear_type": str(data.get("wear_type") or "").strip(),
            "gender":    str(data.get("gender") or "").strip(),
        }
    except Exception:
        return {}


# ---------------------------------------------------------------------------
# Public
# ---------------------------------------------------------------------------

def suggest_category(title: str) -> str:
    """Return a best-guess category name. Empty string if unknown."""
    if not title:
        return ""
    ai = _ai_enrich(title)
    return ai.get("category") or _category_rule(title) or ""


def suggest_tags(title: str, existing_tags: str = "") -> list[str]:
    """Return a list of tags to add.

    Always includes DEFAULT_TOOL_TAG. Adds Men/Women/Unisex and
    "<Gender> Topwear"/"<Gender> Bottomwear" when determinable.
    """
    if not title:
        return [DEFAULT_TOOL_TAG]

    ai = _ai_enrich(title)
    gender = (ai.get("gender") or _gender_tag(title) or "").strip()
    wear   = (ai.get("wear_type") or _wear_type_rule(title) or "").strip()

    tags: list[str] = [DEFAULT_TOOL_TAG]
    if gender in ("Men", "Women", "Unisex"):
        tags.append(gender)
    if gender in ("Men", "Women", "Unisex") and wear in ("Topwear", "Bottomwear"):
        tags.append(f"{gender} {wear}")

    # Preserve the user's existing tags without duplicates
    existing = {t.strip() for t in (existing_tags or "").split(",") if t.strip()}
    merged: list[str] = []
    seen: set[str] = set()
    # User's tags first (preserve their order is hard without original list,
    # but de-dup and merge is enough here).
    for t in (existing_tags or "").split(","):
        t = t.strip()
        if not t or t in seen:
            continue
        seen.add(t)
        merged.append(t)
    for t in tags:
        if t not in seen:
            seen.add(t)
            merged.append(t)
    return merged
