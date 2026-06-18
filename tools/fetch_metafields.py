"""
Read-only utility. Lists all PRODUCT metafield definitions from Shopify
so we can see exact namespace, key, and type for each.

No writes, no mutations — uses GraphQL Admin API.
"""

import os
import sys
import json
import requests
from dotenv import load_dotenv

load_dotenv()

# Anchor output to this script's directory so it lands in tools/ regardless of cwd.
OUTPUT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "metafield_definitions.json")

STORE   = os.getenv("SHOPIFY_STORE", "").strip()
TOKEN   = os.getenv("SHOPIFY_ACCESS_TOKEN", "").strip()
VERSION = os.getenv("SHOPIFY_API_VERSION", "2024-10").strip()

if not STORE or not TOKEN:
    print("ERROR: SHOPIFY_STORE and SHOPIFY_ACCESS_TOKEN must be set in .env")
    sys.exit(1)

URL = f"https://{STORE}/admin/api/{VERSION}/graphql.json"
HEADERS = {
    "X-Shopify-Access-Token": TOKEN,
    "Content-Type": "application/json",
}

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


def fetch_all():
    defs = []
    cursor = None
    while True:
        resp = requests.post(
            URL,
            headers=HEADERS,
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
    print(f"Fetching PRODUCT metafield definitions from {STORE} ...\n")
    defs = fetch_all()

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

    # Also dump raw JSON for reference
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(defs, f, indent=2)
    print(f"\nRaw JSON saved to: {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
