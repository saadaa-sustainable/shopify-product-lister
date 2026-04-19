"""
Two-phase Shopify product upload, shared by CLI and UI.

Phase 1: REST  POST /products.json              (base product + variants + tags)
Phase 2: GQL   metafieldsSet mutation           (typed metafields attached)

Each phase reports its errors independently; a metafield failure does NOT
roll back the product.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from typing import Iterable, Optional

import requests

from shopify_client import ShopifyClient
from metafield_builder import (
    build_metafield_value,
    MetafieldValueError,
    UnsupportedMetafieldType,
)


# ---------------------------------------------------------------------------
# Result types
# ---------------------------------------------------------------------------

@dataclass
class MetafieldOutcome:
    namespace: str
    key: str
    status: str                 # "ok", "skipped", "error"
    detail: str = ""            # error message or "" when ok/skipped


@dataclass
class UploadOutcome:
    row_index: int              # 1-based row number in Excel (= df index + 2)
    product_name: str
    status: str                 # "success", "partial", "error", "skipped"
    shopify_id: Optional[str] = None
    handle: Optional[str] = None
    product_error: Optional[str] = None
    metafields: list[MetafieldOutcome] = field(default_factory=list)
    channels_published: int = 0
    channels_errors: list[str] = field(default_factory=list)
    category_set: Optional[str] = None   # taxonomy name actually applied
    category_errors: list[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _metafield_columns(row) -> list[tuple[str, str, str]]:
    """Return [(column, namespace, key)] for non-empty metafield_ columns."""
    out = []
    for col, val in row.items():
        col_str = str(col).strip()
        if not col_str.startswith("metafield_"):
            continue
        if val is None:
            continue
        text = str(val).strip()
        if not text or text.lower() == "nan":
            continue
        rest = col_str[len("metafield_"):]
        ns, key = (rest.split(".", 1) if "." in rest else ("custom", rest))
        out.append((col_str, ns, key))
    return out


def _rest_product_to_gid(product_id_numeric: int) -> str:
    return f"gid://shopify/Product/{product_id_numeric}"


# ---------------------------------------------------------------------------
# Phase 1 — REST product creation
# ---------------------------------------------------------------------------

def create_product_rest(
    store: str, token: str, api_version: str, product_payload: dict
) -> tuple[Optional[dict], Optional[str]]:
    """Create product via REST Admin API. Returns (product_json, error_message)."""
    url = f"https://{store}/admin/api/{api_version}/products.json"
    headers = {
        "X-Shopify-Access-Token": token,
        "Content-Type": "application/json",
    }
    try:
        resp = requests.post(
            url,
            headers=headers,
            json={"product": product_payload},
            timeout=30,
        )
    except requests.RequestException as e:
        return None, f"Network error: {e}"

    if resp.status_code == 201:
        return resp.json()["product"], None

    # Error path
    try:
        body = resp.json()
        detail = json.dumps(body.get("errors", body))
    except Exception:
        detail = resp.text
    return None, f"HTTP {resp.status_code}: {detail}"


# ---------------------------------------------------------------------------
# Phase 2 — GraphQL metafieldsSet
# ---------------------------------------------------------------------------

_METAFIELDS_SET_MUTATION = """
mutation Set($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) {
    metafields { namespace key }
    userErrors { field message code }
  }
}
"""


def set_metafields(
    client: ShopifyClient,
    owner_gid: str,
    typed_metafields: list[dict],
) -> tuple[list[str], list[str]]:
    """Call metafieldsSet with pre-built typed metafield inputs.

    `typed_metafields` entries look like:
        {"namespace": "custom", "key": "size_chart_note",
         "type": "rich_text_field", "value": "<serialized-json>"}

    Returns (successful_keys, user_errors).
    """
    if not typed_metafields:
        return [], []

    payload = [{**m, "ownerId": owner_gid} for m in typed_metafields]
    data = client.graphql(_METAFIELDS_SET_MUTATION, {"metafields": payload})
    result = data["metafieldsSet"]
    successful = [f"{m['namespace']}.{m['key']}" for m in (result.get("metafields") or [])]
    errors = [f"{e.get('field')}: {e.get('message')}" for e in (result.get("userErrors") or [])]
    return successful, errors


# ---------------------------------------------------------------------------
# Orchestrator: one row → product + metafields
# ---------------------------------------------------------------------------

def upload_row(
    row,
    row_index: int,
    product_payload: dict,
    client: ShopifyClient,
    store: str,
    token: str,
    api_version: str,
) -> UploadOutcome:
    """Create product then attach metafields. Never raises; all errors captured."""
    product_name = str(row.get("product_name", "")).strip() or f"Row {row_index}"

    # Strip the internal AI-suggested-category hint from the REST payload;
    # it's not a Shopify REST field. We'll apply it via GraphQL after create.
    suggested_category = product_payload.pop("_suggested_category", "") or ""

    # --- Phase 1: create product ---
    created, prod_err = create_product_rest(store, token, api_version, product_payload)
    if not created:
        return UploadOutcome(
            row_index=row_index,
            product_name=product_name,
            status="error",
            product_error=prod_err,
        )

    shopify_id = created["id"]
    handle = created.get("handle", "")
    owner_gid = _rest_product_to_gid(shopify_id)

    # --- Phase 2: build typed metafield inputs ---
    mf_outcomes: list[MetafieldOutcome] = []
    typed_inputs: list[dict] = []
    index_of_input: list[int] = []  # map typed_inputs index -> mf_outcomes index

    for col_str, ns, key in _metafield_columns(row):
        mf_def = client.get_metafield_def(ns, key)
        if not mf_def:
            mf_outcomes.append(MetafieldOutcome(ns, key, "error", "metafield definition not found"))
            continue

        raw = str(row.get(col_str, "")).strip()
        try:
            result = build_metafield_value(mf_def, raw, client)
        except (MetafieldValueError, UnsupportedMetafieldType) as e:
            mf_outcomes.append(MetafieldOutcome(ns, key, "error", str(e)))
            continue

        if result is None:
            mf_outcomes.append(MetafieldOutcome(ns, key, "skipped", "empty"))
            continue

        # Queue for GraphQL call; placeholder outcome appended now
        mf_outcomes.append(MetafieldOutcome(ns, key, "pending", ""))
        index_of_input.append(len(mf_outcomes) - 1)
        typed_inputs.append({
            "namespace": ns,
            "key": key,
            "type": result.type_name,
            "value": result.value,
        })

    # --- Phase 2 call ---
    if typed_inputs:
        try:
            successful_keys, user_errors = set_metafields(client, owner_gid, typed_inputs)
        except Exception as e:
            for pos in index_of_input:
                mf_outcomes[pos] = MetafieldOutcome(
                    mf_outcomes[pos].namespace,
                    mf_outcomes[pos].key,
                    "error",
                    f"GraphQL call failed: {e}",
                )
        else:
            success_set = set(successful_keys)
            for pos, inp in zip(index_of_input, typed_inputs):
                full_key = f"{inp['namespace']}.{inp['key']}"
                if full_key in success_set:
                    mf_outcomes[pos] = MetafieldOutcome(inp["namespace"], inp["key"], "ok", "")
                else:
                    # Find a userError that mentions this key, else generic
                    matched = next((ue for ue in user_errors if inp["key"] in ue), None)
                    mf_outcomes[pos] = MetafieldOutcome(
                        inp["namespace"], inp["key"], "error", matched or "rejected by Shopify"
                    )

    # --- Phase 3: set Shopify standard category (best-effort) ---
    category_set: Optional[str] = None
    category_errors: list[str] = []
    if suggested_category:
        try:
            cat_gid = client.find_taxonomy_category_id(suggested_category)
            if cat_gid:
                errs = client.set_product_category(owner_gid, cat_gid)
                if errs:
                    category_errors = errs
                else:
                    category_set = suggested_category
            else:
                category_errors = [f"No taxonomy match for '{suggested_category}'"]
        except Exception as ce:
            category_errors = [f"Category set failed: {ce}"]

    # --- Phase 4: publish to all sales channels ---
    channels_published = 0
    channels_errors: list[str] = []
    try:
        channels_published, channels_errors = client.publish_to_all_channels(owner_gid)
    except Exception as pe:
        channels_errors = [f"publishablePublish failed: {pe}"]

    # --- Final status ---
    any_mf_error   = any(m.status == "error" for m in mf_outcomes)
    any_chan_error = bool(channels_errors)
    status = "partial" if (any_mf_error or any_chan_error) else "success"
    return UploadOutcome(
        row_index=row_index,
        product_name=product_name,
        status=status,
        shopify_id=str(shopify_id),
        handle=handle,
        product_error=None,
        metafields=mf_outcomes,
        channels_published=channels_published,
        channels_errors=channels_errors,
        category_set=category_set,
        category_errors=category_errors,
    )


def client_and_credentials_from_env() -> tuple[ShopifyClient, str, str, str]:
    from dotenv import load_dotenv
    load_dotenv()
    store = os.getenv("SHOPIFY_STORE", "").strip()
    token = os.getenv("SHOPIFY_ACCESS_TOKEN", "").strip()
    version = os.getenv("SHOPIFY_API_VERSION", "2024-10").strip()
    if not store or not token:
        raise RuntimeError("SHOPIFY_STORE and SHOPIFY_ACCESS_TOKEN must be set in .env")
    client = ShopifyClient(store, token, version)
    return client, store, token, version
