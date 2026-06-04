"""
Read-only utility. Lists all PRODUCT metafield definitions from Shopify
so we can see exact namespace, key, and type for each.

No writes, no mutations — uses GraphQL Admin API.

Run:  python fetch_metafields.py [--brand saadaa|weave]
"""

import argparse
import os
import sys
import json
import requests
from dotenv import load_dotenv

load_dotenv()
# Also load the Next.js app's env file, where per-brand creds live for local dev.
load_dotenv(os.path.join(os.path.dirname(__file__), "web", ".env.local"))

# ---------------------------------------------------------------------------
# Brand → env key mapping
# ---------------------------------------------------------------------------
BRAND_ENV_KEYS = {
    "saadaa": ("SAADAA_SHOPIFY_STORE", "SAADAA_SHOPIFY_ACCESS_TOKEN"),
    "weave":  ("WEAVE_SHOPIFY_STORE",  "WEAVE_SHOPIFY_ACCESS_TOKEN"),
}

VERSION = os.getenv("SHOPIFY_API_VERSION", "2024-10").strip()

QUERY = """
query ProductMetafieldDefs($cursor: String) {
  metafieldDefinitions(first: 100, ownerType: PRODUCT, after: $cursor) {
    edges {
      cursor
      node {
        id
        name
        namespace
        key
        description
        type { name }
        validations { name value }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
"""


def fetch_all(url, headers):
    defs = []
    cursor = None
    while True:
        resp = requests.post(
            url,
            headers=headers,
            json={"query": QUERY, "variables": {"cursor": cursor}},
            timeout=30,
        )
        resp.raise_for_status()
        data = resp.json()
        if "errors" in data:
            print("GraphQL errors:", json.dumps(data["errors"], indent=2))
            sys.exit(1)
        block = data["data"]["metafieldDefinitions"]
        for edge in block["edges"]:
            defs.append(edge["node"])
        if not block["pageInfo"]["hasNextPage"]:
            break
        cursor = block["pageInfo"]["endCursor"]
    return defs


def main():
    parser = argparse.ArgumentParser(
        description="Fetch Shopify product metafield definitions for a given brand"
    )
    parser.add_argument(
        "--brand",
        choices=list(BRAND_ENV_KEYS.keys()),
        default="saadaa",
        help="Which brand's Shopify store to fetch from (default: saadaa)",
    )
    args = parser.parse_args()

    brand = args.brand
    store_key, token_key = BRAND_ENV_KEYS[brand]

    STORE = os.getenv(store_key, "").strip()
    TOKEN = os.getenv(token_key, "").strip()

    if not STORE or not TOKEN:
        print(f"ERROR: {store_key} and {token_key} must be set in .env")
        sys.exit(1)

    url = f"https://{STORE}/admin/api/{VERSION}/graphql.json"
    headers = {
        "X-Shopify-Access-Token": TOKEN,
        "Content-Type": "application/json",
    }

    print(f"Fetching PRODUCT metafield definitions from {STORE} ...\n")
    defs = fetch_all(url, headers)

    if not defs:
        print("No product metafield definitions found.")
        return

    print(f"Found {len(defs)} definitions:\n")
    print(f"{'#':>3}  {'NAME':<28} {'NAMESPACE':<14} {'KEY':<28} {'TYPE':<32}")
    print("-" * 110)
    for i, d in enumerate(defs, 1):
        name = (d.get("name") or "")[:28]
        ns   = (d.get("namespace") or "")[:14]
        key  = (d.get("key") or "")[:28]
        t    = (d.get("type", {}).get("name") or "")[:32]
        print(f"{i:>3}  {name:<28} {ns:<14} {key:<28} {t:<32}")

    # Dump raw JSON with brand-suffixed filename
    out_file = f"metafield_definitions_{brand}.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(defs, f, indent=2)
    print(f"\nRaw JSON saved to: {out_file}")


if __name__ == "__main__":
    main()
