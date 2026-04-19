"""
Shopify Product Lister
Reads product data from an Excel file and creates products via Shopify Admin API.

Usage:
    python main.py products.xlsx            # Upload products
    python main.py products.xlsx --dry-run  # Preview without uploading
"""

import os
import sys
import json
import argparse
import requests
import pandas as pd
from dotenv import load_dotenv
from colorama import Fore, Style, init as colorama_init

# Ensure terminal output can handle Unicode glyphs (✓, ✗, →, •) on Windows.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8")
    except (AttributeError, Exception):
        pass

from shopify_client import ShopifyClient
from metafield_builder import (
    build_metafield_value,
    MetafieldValueError,
    UnsupportedMetafieldType,
)
from ai_enrichment import suggest_tags, suggest_category

colorama_init(autoreset=True)
load_dotenv()

SHOPIFY_STORE = os.getenv("SHOPIFY_STORE", "").strip()
SHOPIFY_TOKEN = os.getenv("SHOPIFY_ACCESS_TOKEN", "").strip()
API_VERSION = os.getenv("SHOPIFY_API_VERSION", "2024-10").strip()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def ok(msg):
    print(f"  {Fore.GREEN}✓{Style.RESET_ALL} {msg}")

def err(msg):
    print(f"  {Fore.RED}✗{Style.RESET_ALL} {msg}")

def info(msg):
    print(f"  {Fore.CYAN}→{Style.RESET_ALL} {msg}")

def warn(msg):
    print(f"  {Fore.YELLOW}⚠{Style.RESET_ALL} {msg}")


def check_env():
    """Validate that required environment variables are set."""
    missing = []
    if not SHOPIFY_STORE:
        missing.append("SHOPIFY_STORE")
    if not SHOPIFY_TOKEN:
        missing.append("SHOPIFY_ACCESS_TOKEN")
    if missing:
        print(f"{Fore.RED}Missing environment variables: {', '.join(missing)}")
        print(f"Copy .env.example to .env and fill in your credentials.{Style.RESET_ALL}")
        sys.exit(1)


def get_headers():
    return {
        "X-Shopify-Access-Token": SHOPIFY_TOKEN,
        "Content-Type": "application/json",
    }


def plaintext_to_html(text: str) -> str:
    """Convert plain text with newlines into minimally-formatted HTML.

    - If the text already contains HTML tags, return as-is.
    - Blank lines split into <p> paragraphs.
    - Single newlines within a paragraph become <br>.
    """
    if not text:
        return ""
    if "<" in text and ">" in text:
        # Looks like the user already wrote HTML — don't double-wrap.
        return text
    import re as _re
    paragraphs = [p.strip() for p in _re.split(r"\n\s*\n", text) if p.strip()]
    if not paragraphs:
        return ""
    # Within each paragraph, keep single newlines as <br>.
    html_paragraphs = []
    for para in paragraphs:
        lines = [line.strip() for line in para.split("\n") if line.strip()]
        html_paragraphs.append("<p>" + "<br>".join(lines) + "</p>")
    return "".join(html_paragraphs)


def safe_str(value, default=""):
    """Convert a cell value to string, handling NaN/None gracefully."""
    if value is None:
        return default
    try:
        import math
        if math.isnan(float(value)):
            return default
    except (TypeError, ValueError):
        pass
    return str(value).strip()


# ---------------------------------------------------------------------------
# Variant / SKU / Weight parsing
# ---------------------------------------------------------------------------

def parse_sku_map(sku_str, option_values):
    """
    Accepts three formats:
      1. Plain prefix:           "TEE-001"                              → XS:TEE-001-XS, ...
      2. Per-variant map:        "XS:TEE-XS,S:TEE-S,M:TEE-M"            → explicit per size
      3. Positional list:        "TEE-S,TEE-M,TEE-L,TEE-XL,TEE-2XL"     → position-aligned to option_values
    Returns dict: {option_value: sku}
    """
    sku_map = {}
    if not sku_str:
        return sku_map

    if ":" in sku_str:
        # Format 2: key:value pairs
        for pair in sku_str.split(","):
            pair = pair.strip()
            if ":" in pair:
                k, v = pair.split(":", 1)
                sku_map[k.strip()] = v.strip()
        return sku_map

    if "," in sku_str:
        parts = [p.strip() for p in sku_str.split(",") if p.strip()]
        if len(parts) == len(option_values):
            # Format 3: positional list aligned with option_values
            for val, sku in zip(option_values, parts):
                sku_map[val] = sku
            return sku_map
        # Length mismatch — fall through to prefix mode with full string (legacy)

    # Format 1: treat as prefix
    for val in option_values:
        sku_map[val] = f"{sku_str}-{val}"
    return sku_map


def parse_weight_map(weights_str):
    """
    Parses:  "XS:0.3,S:0.35,M:0.4,L:0.45,XL:0.5,2XL:0.55,3XL:0.6,4XL:0.65"
    Returns dict: {option_value: float_weight}
    """
    weight_map = {}
    if not weights_str:
        return weight_map

    for pair in weights_str.split(","):
        pair = pair.strip()
        if ":" in pair:
            k, v = pair.split(":", 1)
            try:
                weight_map[k.strip()] = float(v.strip())
            except ValueError:
                warn(f"Invalid weight value: '{pair}' — skipping")

    return weight_map


def parse_price_map(price_str, option_values):
    """
    Accepts:
      1. Single price:       "29.99"                  → all variants get 29.99
      2. Per-variant map:    "XS:19.99,M:24.99"
      3. Positional list:    "19.99,24.99,29.99,..."  → aligned to option_values (when count matches)
    Returns dict: {option_value: str_price}
    """
    price_map = {}
    if not price_str:
        return price_map

    if ":" in price_str:
        for pair in price_str.split(","):
            pair = pair.strip()
            if ":" in pair:
                k, v = pair.split(":", 1)
                price_map[k.strip()] = v.strip()
        return price_map

    if "," in price_str:
        parts = [p.strip() for p in price_str.split(",") if p.strip()]
        if len(parts) == len(option_values):
            for val, p in zip(option_values, parts):
                price_map[val] = p
            return price_map
        # Count mismatch — fall through to broadcast the raw value

    for val in option_values:
        price_map[val] = price_str
    return price_map


def _to_grams(value: float) -> float:
    """Interpret Excel weights as grams. If the user typed a kg-style
    decimal (< 10), convert to grams; otherwise assume grams directly.
    So 0.140 → 140 g, 140 → 140 g, 1.2 → 1200 g, 250 → 250 g."""
    if value <= 0:
        return 0.0
    return value * 1000.0 if value < 10 else value


def build_variants(option_values, sku_map, weight_map, price_map, cap_map=None):
    """Build Shopify variant objects for a list of option values."""
    cap_map = cap_map or {}
    variants = []
    for val in option_values:
        variant = {
            "option1": val,
            "sku": sku_map.get(val, ""),
            "weight": _to_grams(weight_map.get(val, 0.0)),
            "weight_unit": "g",
            # Enable inventory tracking so the product shows "available" counts
            # (manual listings do this; matching parity).
            "inventory_management": "shopify",
            "inventory_policy": "deny",
        }
        if val in price_map:
            variant["price"] = price_map[val]
        if val in cap_map:
            variant["compare_at_price"] = cap_map[val]
        variants.append(variant)
    return variants


# ---------------------------------------------------------------------------
# Product payload builder
# ---------------------------------------------------------------------------

def build_product_payload(row):
    """Convert a single Excel row (dict-like) into a Shopify product payload."""

    title        = safe_str(row.get("product_name"))
    # Status is intentionally always "draft" — user reviews and publishes
    # manually in Shopify admin after upload. Any Excel value is ignored.
    status       = "draft"
    description  = safe_str(row.get("description"))
    tags         = safe_str(row.get("tags"))
    product_type = safe_str(row.get("product_type"))
    meta_desc    = safe_str(row.get("meta_description"))
    vendor       = safe_str(row.get("vendor"))
    option_name  = safe_str(row.get("option_name"), "Size")
    option_vals  = safe_str(row.get("option_values"))
    sku_raw      = safe_str(row.get("sku"))
    weights_raw  = safe_str(row.get("variant_weights"))
    # Accept both new (base_price) and legacy (price) column names.
    price_raw    = safe_str(row.get("base_price") or row.get("price"), "0.00")
    cap_raw      = safe_str(row.get("compare_at_price"))

    if not title:
        raise ValueError("product_name is required")

    # Build option values list
    if option_vals:
        values = [v.strip() for v in option_vals.split(",") if v.strip()]
    else:
        values = []

    # Build maps
    sku_map    = parse_sku_map(sku_raw, values)
    weight_map = parse_weight_map(weights_raw)
    price_map  = parse_price_map(price_raw, values)
    cap_map    = parse_price_map(cap_raw, values) if cap_raw else {}

    # Build variants
    if values:
        variants = build_variants(values, sku_map, weight_map, price_map, cap_map)
    else:
        # Single-variant product (no options)
        single_variant = {
            "sku": sku_raw,
            "weight": 0.0,
            "weight_unit": "g",
            "price": price_raw or "0.00",
            "inventory_management": "shopify",
            "inventory_policy": "deny",
        }
        if cap_raw:
            single_variant["compare_at_price"] = cap_raw
        variants = [single_variant]

    # Auto-enrich tags from the title (AI + rules): Men/Women/Unisex,
    # <Gender> Topwear/Bottomwear, and the tool-signature tag.
    enriched_tags = suggest_tags(title, tags)

    # AI-suggested category is applied via a post-create GraphQL call in
    # uploader.py (productUpdate + taxonomy lookup). Pass it through on the
    # product dict so uploader can pick it up without re-running AI.
    suggested_category = suggest_category(title)

    product = {
        "title": title,
        "body_html": plaintext_to_html(description),
        "product_type": product_type or suggested_category,
        "tags": ", ".join(enriched_tags),
        "status": status,
        "variants": variants,
        "_suggested_category": suggested_category,  # internal, stripped before REST
    }

    if vendor:
        product["vendor"] = vendor

    if values:
        product["options"] = [{"name": option_name, "values": values}]

    # Phase-1 metafields only. Custom metafields (columns starting with
    # "metafield_") are handled by Phase 2 (uploader.set_metafields) with
    # correct typed values — DO NOT add them here, REST will reject them
    # when their definition type isn't single_line_text_field.
    metafields = []
    if meta_desc:
        metafields.append({
            "namespace": "global",
            "key": "description_tag",
            "value": meta_desc,
            "type": "single_line_text_field",
        })
    if metafields:
        product["metafields"] = metafields

    return {"product": product}


# ---------------------------------------------------------------------------
# Shopify API
# ---------------------------------------------------------------------------

def create_product(payload):
    url = f"https://{SHOPIFY_STORE}/admin/api/{API_VERSION}/products.json"
    return requests.post(url, headers=get_headers(), json=payload, timeout=30)


# ---------------------------------------------------------------------------
# Pre-flight validation (read-only)
# ---------------------------------------------------------------------------

def _metafield_columns(row) -> list[tuple[str, str, str]]:
    """Return [(column_name, namespace, key), ...] for all metafield_* columns with non-empty values."""
    out = []
    for col, val in row.items():
        col_str = str(col).strip()
        if not col_str.startswith("metafield_"):
            continue
        if not safe_str(val):
            continue
        rest = col_str[len("metafield_"):]
        if "." in rest:
            ns, key = rest.split(".", 1)
        else:
            ns, key = "custom", rest
        out.append((col_str, ns, key))
    return out


def validate_row(row, row_idx: int, client: ShopifyClient) -> list[str]:
    """Return list of human-readable issue strings for this row. Empty = OK."""
    issues: list[str] = []

    # --- Required / basic ---
    title = safe_str(row.get("product_name"))
    if not title:
        issues.append("product_name is required")

    # --- Variant consistency (option_values vs sku vs weights) ---
    option_vals = safe_str(row.get("option_values"))
    if option_vals:
        values = [v.strip() for v in option_vals.split(",") if v.strip()]
        weights_raw = safe_str(row.get("variant_weights"))
        if weights_raw:
            weight_map = parse_weight_map(weights_raw)
            missing = [v for v in values if v not in weight_map]
            if missing:
                issues.append(f"variant_weights missing entries for: {', '.join(missing)}")

    # --- Metafields ---
    for col_str, ns, key in _metafield_columns(row):
        mf_def = client.get_metafield_def(ns, key)
        if not mf_def:
            issues.append(
                f"{col_str}: no Shopify metafield definition found for {ns}.{key} "
                f"(refresh metafield_definitions.json or check namespace/key)"
            )
            continue
        raw = safe_str(row.get(col_str))
        try:
            result = build_metafield_value(mf_def, raw, client)
            if result and result.warnings:
                for w in result.warnings:
                    issues.append(f"{col_str}: {w}")
        except MetafieldValueError as e:
            issues.append(f"{col_str}: {e}")
        except UnsupportedMetafieldType as e:
            issues.append(f"{col_str}: {e}")
        except requests.RequestException as e:
            issues.append(f"{col_str}: network error during lookup — {e}")

    return issues


def validate_all(df: pd.DataFrame) -> int:
    """Run validation over all rows. Returns 0 if clean, 1 otherwise."""
    print(f"\n{Fore.CYAN}{'='*60}")
    print(f"  Pre-flight validation — {len(df)} product(s)")
    print(f"  Store: {SHOPIFY_STORE}  (no writes)")
    print(f"{'='*60}{Style.RESET_ALL}\n")

    try:
        client = ShopifyClient(SHOPIFY_STORE, SHOPIFY_TOKEN, API_VERSION)
        client.load_metafield_definitions()
    except Exception as e:
        print(f"{Fore.RED}Failed to initialise Shopify client: {e}{Style.RESET_ALL}")
        return 1

    total_issues = 0
    rows_with_issues = 0

    for idx, row in df.iterrows():
        product_name = safe_str(row.get("product_name"), f"Row {idx + 2}")
        issues = validate_row(row, idx, client)
        if not issues:
            ok(f"[{idx+1}] {product_name}")
        else:
            rows_with_issues += 1
            total_issues += len(issues)
            err(f"[{idx+1}] {product_name} — {len(issues)} issue(s)")
            for msg in issues:
                print(f"        {Fore.YELLOW}• {msg}{Style.RESET_ALL}")

    print(f"\n{Fore.CYAN}{'='*60}")
    if total_issues == 0:
        print(f"  {Fore.GREEN}✓ All {len(df)} row(s) valid. Ready to upload.")
        print(f"{Fore.CYAN}{'='*60}{Style.RESET_ALL}")
        return 0
    else:
        print(f"  {Fore.RED}✗ {rows_with_issues} row(s) have issues ({total_issues} total).")
        print(f"  Fix the Excel and re-run validation before uploading.")
        print(f"{Fore.CYAN}{'='*60}{Style.RESET_ALL}")
        return 1


# ---------------------------------------------------------------------------
# Main processing loop
# ---------------------------------------------------------------------------

def process_excel(filepath, dry_run=False):
    print(f"\n{Fore.CYAN}{'='*55}")
    print(f"  Shopify Product Lister")
    print(f"  Store : {SHOPIFY_STORE}")
    print(f"  File  : {filepath}")
    print(f"  Mode  : {'DRY RUN (no changes)' if dry_run else 'LIVE UPLOAD'}")
    print(f"{'='*55}{Style.RESET_ALL}\n")

    # Read Excel
    try:
        df = pd.read_excel(filepath, dtype=str)
    except FileNotFoundError:
        print(f"{Fore.RED}File not found: {filepath}{Style.RESET_ALL}")
        sys.exit(1)
    except Exception as e:
        print(f"{Fore.RED}Error reading Excel file: {e}{Style.RESET_ALL}")
        sys.exit(1)

    # Normalize column names: lowercase + underscores
    df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]

    # Drop completely empty rows
    df = df.dropna(how="all").reset_index(drop=True)

    if df.empty:
        print(f"{Fore.YELLOW}No data rows found in the Excel file.{Style.RESET_ALL}")
        sys.exit(0)

    print(f"Found {len(df)} product(s) to process.\n")

    results = []

    for idx, row in df.iterrows():
        product_name = safe_str(row.get("product_name"), f"Row {idx + 2}")
        print(f"{Fore.WHITE}[{idx+1}/{len(df)}] {product_name}{Style.RESET_ALL}")

        try:
            payload = build_product_payload(row)
        except ValueError as ve:
            err(f"Skipped — {ve}")
            results.append({"row": idx + 2, "product": product_name, "status": "skipped", "detail": str(ve)})
            continue

        if dry_run:
            preview = json.dumps(payload["product"], indent=2)
            info(f"DRY RUN payload preview:\n{preview[:600]}{'...' if len(preview) > 600 else ''}")
            results.append({"row": idx + 2, "product": product_name, "status": "dry_run", "detail": ""})
            continue

        try:
            resp = create_product(payload)
            if resp.status_code == 201:
                created = resp.json()["product"]
                ok(f"Created | ID: {created['id']} | Handle: {created.get('handle', '')}")
                results.append({
                    "row": idx + 2,
                    "product": product_name,
                    "status": "success",
                    "shopify_id": created["id"],
                    "handle": created.get("handle", ""),
                    "detail": "",
                })
            else:
                body = resp.json()
                error_detail = json.dumps(body.get("errors", body))
                err(f"HTTP {resp.status_code} — {error_detail}")
                results.append({
                    "row": idx + 2,
                    "product": product_name,
                    "status": "error",
                    "detail": error_detail,
                })
        except requests.RequestException as re:
            err(f"Request failed — {re}")
            results.append({"row": idx + 2, "product": product_name, "status": "error", "detail": str(re)})

    # ---- Summary ----
    success_count = sum(1 for r in results if r["status"] == "success")
    error_count   = sum(1 for r in results if r["status"] == "error")
    skip_count    = sum(1 for r in results if r["status"] == "skipped")

    print(f"\n{Fore.CYAN}{'='*55}")
    print(f"  Results: {len(results)} total")
    print(f"  {Fore.GREEN}✓ Success : {success_count}")
    print(f"  {Fore.RED}✗ Errors  : {error_count}")
    if skip_count:
        print(f"  {Fore.YELLOW}⚠ Skipped : {skip_count}")
    print(f"{Fore.CYAN}{'='*55}{Style.RESET_ALL}")

    # Save results log
    results_df = pd.DataFrame(results)
    out_path = "upload_results.xlsx"
    results_df.to_excel(out_path, index=False)
    print(f"\nResults log saved to: {Fore.CYAN}{out_path}{Style.RESET_ALL}")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Upload products to Shopify from an Excel file.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python main.py products.xlsx
  python main.py products.xlsx --dry-run
        """,
    )
    parser.add_argument("file", help="Path to the Excel file (.xlsx)")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview payloads without making any API calls",
    )
    parser.add_argument(
        "--validate-only",
        action="store_true",
        help="Run read-only pre-flight checks (resolve handles, verify metafield types). No writes.",
    )
    args = parser.parse_args()

    # Both --validate-only and live upload need env. Only pure --dry-run can skip.
    if not args.dry_run:
        check_env()

    if args.validate_only:
        # Load Excel and validate only.
        try:
            df = pd.read_excel(args.file, dtype=str)
        except FileNotFoundError:
            print(f"{Fore.RED}File not found: {args.file}{Style.RESET_ALL}")
            sys.exit(1)
        df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]
        df = df.dropna(how="all").reset_index(drop=True)

        # Drop the notes row (row 2 in the template) — it's informational only.
        # Heuristic: if the first row's product_name is obviously not a real name
        # (contains phrases like "Required" or ends with "."), skip it.
        if not df.empty:
            first_name = safe_str(df.iloc[0].get("product_name"))
            if first_name.lower().startswith(("required.", "required ")) or "required" in first_name.lower()[:20]:
                df = df.iloc[1:].reset_index(drop=True)

        if df.empty:
            print(f"{Fore.YELLOW}No data rows to validate.{Style.RESET_ALL}")
            sys.exit(0)

        exit_code = validate_all(df)
        sys.exit(exit_code)

    process_excel(args.file, dry_run=args.dry_run)
