"""
Convert a raw Excel cell value into the correctly-typed Shopify metafield value.

Each Shopify metafield type has its own serialization rules. This module
normalizes them so main.py can just hand over (definition, raw_value) and
get a ready-to-send string.

Types covered:
  single_line_text_field   → raw string
  multi_line_text_field    → raw string
  rich_text_field          → JSON string wrapping text into Shopify's schema
  boolean                  → "true" / "false"
  number_integer           → string of int
  number_decimal           → string of decimal
  product_reference        → single GID string
  list.product_reference   → JSON array of GIDs
  metaobject_reference     → single GID string
  list.metaobject_reference→ JSON array of GIDs
  color                    → raw string (hex or rgb)

Unsupported types raise UnsupportedMetafieldType so the caller can log and skip.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Optional

from shopify_client import ShopifyClient


class UnsupportedMetafieldType(Exception):
    pass


class MetafieldValueError(Exception):
    """Raised when the raw value can't be converted to the required type (e.g. handle not found)."""


@dataclass
class BuildResult:
    value: str                     # ready-to-send value string
    type_name: str                 # Shopify type name (for the metafieldsSet payload)
    warnings: list[str]            # non-fatal issues


def _split_list(raw: str) -> list[str]:
    # Accept comma or pipe; strip whitespace; drop empties.
    parts = re.split(r"[,|]", raw or "")
    return [p.strip() for p in parts if p.strip()]


def _rich_text_json(text: str) -> str:
    """Wrap plain text into Shopify rich_text_field schema.

    Every single newline becomes its own paragraph so line breaks in an Excel
    cell (Alt+Enter) render as visible line breaks in Shopify admin — matching
    how a human would paste the same text through the admin UI.
    """
    # Turn HTML line-ending tags into newlines before stripping tags, so
    # content pasted from a rich editor still produces one paragraph per line.
    with_newlines = re.sub(r"<br\s*/?>", "\n", text or "", flags=re.IGNORECASE)
    with_newlines = re.sub(r"</p>|</div>|</li>", "\n", with_newlines, flags=re.IGNORECASE)
    clean = re.sub(r"<[^>]+>", "", with_newlines).strip()
    # Normalize line endings: Windows \r\n, classic Mac \r, literal "\n",
    # and pipe "|" (handy when Excel cells come through as one long line).
    clean = (
        clean.replace("\r\n", "\n")
             .replace("\r", "\n")
             .replace("\\n", "\n")
             .replace("|", "\n")
    )
    if not clean:
        return ""
    children = []
    for line in clean.split("\n"):
        line = line.strip()
        if not line:
            # Preserve blank lines as an empty paragraph (visible vertical gap).
            children.append({"type": "paragraph", "children": [{"type": "text", "value": ""}]})
            continue
        children.append({
            "type": "paragraph",
            "children": [{"type": "text", "value": line}],
        })
    # Trim leading/trailing blank paragraphs
    while children and children[0]["children"][0]["value"] == "":
        children.pop(0)
    while children and children[-1]["children"][0]["value"] == "":
        children.pop()
    if not children:
        return ""
    return json.dumps({"type": "root", "children": children})


def build_metafield_value(
    metafield_def: dict,
    raw_value: str,
    client: ShopifyClient,
) -> Optional[BuildResult]:
    """Return a BuildResult, or None if the raw value is empty (skip this metafield).

    Raises MetafieldValueError for unresolved references.
    Raises UnsupportedMetafieldType for types we haven't implemented.
    """
    raw = (raw_value or "").strip()
    if not raw:
        return None

    type_name = metafield_def["type"]["name"]
    warnings: list[str] = []

    # -------------------- text types --------------------
    if type_name in ("single_line_text_field", "multi_line_text_field", "color", "url"):
        return BuildResult(value=raw, type_name=type_name, warnings=warnings)

    if type_name == "rich_text_field":
        json_str = _rich_text_json(raw)
        if not json_str:
            return None
        return BuildResult(value=json_str, type_name=type_name, warnings=warnings)

    # -------------------- scalars --------------------
    if type_name == "boolean":
        truthy = raw.lower() in ("true", "yes", "1", "y")
        return BuildResult(value="true" if truthy else "false", type_name=type_name, warnings=warnings)

    if type_name == "number_integer":
        try:
            return BuildResult(value=str(int(float(raw))), type_name=type_name, warnings=warnings)
        except ValueError:
            raise MetafieldValueError(f"Not a valid integer: '{raw}'")

    if type_name == "number_decimal":
        try:
            return BuildResult(value=str(float(raw)), type_name=type_name, warnings=warnings)
        except ValueError:
            raise MetafieldValueError(f"Not a valid decimal: '{raw}'")

    # -------------------- product references --------------------
    if type_name == "product_reference":
        gid = client.get_product_id_by_handle(raw)
        if not gid:
            raise MetafieldValueError(f"Product handle not found: '{raw}'")
        return BuildResult(value=gid, type_name=type_name, warnings=warnings)

    if type_name == "list.product_reference":
        handles = _split_list(raw)
        gids: list[str] = []
        for h in handles:
            gid = client.get_product_id_by_handle(h)
            if not gid:
                raise MetafieldValueError(f"Product handle not found: '{h}'")
            gids.append(gid)
        return BuildResult(value=json.dumps(gids), type_name=type_name, warnings=warnings)

    # -------------------- metaobject references --------------------
    if type_name in ("metaobject_reference", "list.metaobject_reference"):
        mo_def_gid = client.extract_metaobject_definition_id(metafield_def)
        if not mo_def_gid:
            raise MetafieldValueError(
                f"Metafield '{metafield_def.get('key')}' has no metaobject_definition_id validation — cannot resolve handles."
            )
        mo_type = client.get_metaobject_type_for_def(mo_def_gid)
        if not mo_type:
            raise MetafieldValueError(
                f"Could not determine metaobject type for definition {mo_def_gid}"
            )

        if type_name == "metaobject_reference":
            gid = client.get_metaobject_id_by_handle(mo_type, raw)
            if not gid:
                raise MetafieldValueError(f"Metaobject handle not found (type={mo_type}): '{raw}'")
            return BuildResult(value=gid, type_name=type_name, warnings=warnings)

        # list.metaobject_reference
        handles = _split_list(raw)
        gids = []
        for h in handles:
            gid = client.get_metaobject_id_by_handle(mo_type, h)
            if not gid:
                raise MetafieldValueError(f"Metaobject handle not found (type={mo_type}): '{h}'")
            gids.append(gid)
        return BuildResult(value=json.dumps(gids), type_name=type_name, warnings=warnings)

    # -------------------- not implemented --------------------
    raise UnsupportedMetafieldType(
        f"Type '{type_name}' is not yet supported by the uploader "
        f"(metafield: {metafield_def.get('namespace')}.{metafield_def.get('key')})"
    )
