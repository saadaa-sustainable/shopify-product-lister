"""
Thin Shopify Admin API client.

Responsibilities:
- Load metafield definitions (cached from metafield_definitions.json or fetched live).
- Resolve product handles → GIDs (cached).
- Resolve metaobject handles → GIDs (cached).
- Look up metaobject type for a given metaobject_reference metafield definition.

Read-only. No writes.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Optional

import requests


class ShopifyClient:
    def __init__(self, store: str, token: str, api_version: str):
        if not store or not token:
            raise ValueError("Store and token are required")
        self.store = store
        self.token = token
        self.api_version = api_version
        self.base_url = f"https://{store}/admin/api/{api_version}"
        self.graphql_url = f"{self.base_url}/graphql.json"
        self.headers = {
            "X-Shopify-Access-Token": token,
            "Content-Type": "application/json",
        }

        # Caches
        self._product_handle_cache: dict[str, Optional[str]] = {}
        self._metaobject_handle_cache: dict[tuple[str, str], Optional[str]] = {}
        self._metaobject_type_for_def: dict[str, Optional[str]] = {}
        self._metafield_defs_by_key: dict[tuple[str, str], dict] = {}
        self._metafield_defs_loaded = False
        self._publication_ids_cache: Optional[list[str]] = None

    # ------------------------------------------------------------------
    # Low-level
    # ------------------------------------------------------------------

    def graphql(self, query: str, variables: Optional[dict] = None) -> dict:
        resp = requests.post(
            self.graphql_url,
            headers=self.headers,
            json={"query": query, "variables": variables or {}},
            timeout=30,
        )
        resp.raise_for_status()
        data = resp.json()
        if "errors" in data:
            raise RuntimeError(f"GraphQL errors: {json.dumps(data['errors'])}")
        return data["data"]

    # ------------------------------------------------------------------
    # Metafield definitions
    # ------------------------------------------------------------------

    def load_metafield_definitions(self, cache_file: str = "metafield_definitions.json") -> None:
        """Load metafield definitions from local cache file if present, else fetch and save."""
        path = Path(cache_file)
        if path.exists():
            with open(path, "r", encoding="utf-8") as f:
                defs = json.load(f)
        else:
            defs = self._fetch_metafield_definitions()
            with open(path, "w", encoding="utf-8") as f:
                json.dump(defs, f, indent=2)

        for d in defs:
            key = (d.get("namespace", ""), d.get("key", ""))
            self._metafield_defs_by_key[key] = d
        self._metafield_defs_loaded = True

    def _fetch_metafield_definitions(self) -> list[dict]:
        query = """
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
        defs = []
        cursor = None
        while True:
            data = self.graphql(query, {"cursor": cursor})
            block = data["metafieldDefinitions"]
            for edge in block["edges"]:
                defs.append(edge["node"])
            if not block["pageInfo"]["hasNextPage"]:
                break
            cursor = block["pageInfo"]["endCursor"]
        return defs

    def get_metafield_def(self, namespace: str, key: str) -> Optional[dict]:
        if not self._metafield_defs_loaded:
            self.load_metafield_definitions()
        return self._metafield_defs_by_key.get((namespace, key))

    # ------------------------------------------------------------------
    # Product handle → GID
    # ------------------------------------------------------------------

    def get_product_id_by_handle(self, handle: str) -> Optional[str]:
        handle = handle.strip()
        if not handle:
            return None
        if handle in self._product_handle_cache:
            return self._product_handle_cache[handle]

        query = """
        query ($handle: String!) {
          productByHandle(handle: $handle) { id }
        }
        """
        data = self.graphql(query, {"handle": handle})
        product = data.get("productByHandle")
        gid = product["id"] if product else None
        self._product_handle_cache[handle] = gid
        return gid

    # ------------------------------------------------------------------
    # Metaobject handle → GID
    # ------------------------------------------------------------------

    def get_metaobject_type_for_def(self, metaobject_definition_gid: str) -> Optional[str]:
        """Given a metaobject definition GID, return its type string (e.g. 'specification')."""
        if metaobject_definition_gid in self._metaobject_type_for_def:
            return self._metaobject_type_for_def[metaobject_definition_gid]

        query = """
        query ($id: ID!) {
          metaobjectDefinition(id: $id) { type }
        }
        """
        data = self.graphql(query, {"id": metaobject_definition_gid})
        defn = data.get("metaobjectDefinition")
        type_str = defn["type"] if defn else None
        self._metaobject_type_for_def[metaobject_definition_gid] = type_str
        return type_str

    def get_metaobject_id_by_handle(self, type_str: str, handle: str) -> Optional[str]:
        handle = handle.strip()
        if not handle or not type_str:
            return None
        cache_key = (type_str, handle)
        if cache_key in self._metaobject_handle_cache:
            return self._metaobject_handle_cache[cache_key]

        query = """
        query ($handle: MetaobjectHandleInput!) {
          metaobjectByHandle(handle: $handle) { id }
        }
        """
        data = self.graphql(query, {"handle": {"type": type_str, "handle": handle}})
        obj = data.get("metaobjectByHandle")
        gid = obj["id"] if obj else None
        self._metaobject_handle_cache[cache_key] = gid
        return gid

    # ------------------------------------------------------------------
    # Convenience: extract metaobject_definition_id from a metafield def's validations
    # ------------------------------------------------------------------

    @staticmethod
    def extract_metaobject_definition_id(metafield_def: dict) -> Optional[str]:
        for v in metafield_def.get("validations") or []:
            if v.get("name") == "metaobject_definition_id":
                return v.get("value")
        return None

    # ------------------------------------------------------------------
    # Sales channels / publications
    # ------------------------------------------------------------------

    def get_all_publication_ids(self) -> list[str]:
        """Return GIDs of every publication (sales channel) on the store. Cached."""
        if self._publication_ids_cache is not None:
            return self._publication_ids_cache
        query = """
        query AllPublications($cursor: String) {
          publications(first: 50, after: $cursor) {
            edges {
              cursor
              node { id name }
            }
            pageInfo { hasNextPage endCursor }
          }
        }
        """
        ids: list[str] = []
        cursor = None
        while True:
            data = self.graphql(query, {"cursor": cursor})
            block = data["publications"]
            for edge in block["edges"]:
                ids.append(edge["node"]["id"])
            if not block["pageInfo"]["hasNextPage"]:
                break
            cursor = block["pageInfo"]["endCursor"]
        self._publication_ids_cache = ids
        return ids

    # ------------------------------------------------------------------
    # Standard product taxonomy (category)
    # ------------------------------------------------------------------

    def find_taxonomy_category_id(self, search: str) -> Optional[str]:
        """Search Shopify's standard product taxonomy for a category by name.

        Returns the best-match node's GID, or None if no match. Cached.
        """
        if not search:
            return None
        cache = getattr(self, "_taxonomy_cache", None)
        if cache is None:
            cache = {}
            self._taxonomy_cache = cache
        key = search.strip().lower()
        if key in cache:
            return cache[key]
        query = """
        query SearchTax($q: String!) {
          taxonomy {
            categories(first: 5, search: $q) {
              edges { node { id name fullName } }
            }
          }
        }
        """
        try:
            data = self.graphql(query, {"q": search})
            edges = data["taxonomy"]["categories"]["edges"]
            node_id = edges[0]["node"]["id"] if edges else None
        except Exception:
            node_id = None
        cache[key] = node_id
        return node_id

    def set_product_category(self, product_gid: str, category_gid: str) -> list[str]:
        """Set a product's standard taxonomy category. Returns error list."""
        mutation = """
        mutation UpdCat($product: ProductUpdateInput!) {
          productUpdate(product: $product) {
            product { id category { id name } }
            userErrors { field message }
          }
        }
        """
        try:
            data = self.graphql(
                mutation,
                {"product": {"id": product_gid, "category": category_gid}},
            )
        except Exception as e:
            return [f"productUpdate failed: {e}"]
        errs = data["productUpdate"].get("userErrors", [])
        return [f"{u.get('field')}: {u.get('message')}" for u in errs]

    def get_all_publications(self) -> list[dict]:
        """Return [{id, name}] for every publication (sales channel). Cached."""
        if getattr(self, "_publications_full_cache", None) is not None:
            return self._publications_full_cache
        query = """
        query AllPublications($cursor: String) {
          publications(first: 50, after: $cursor) {
            edges {
              cursor
              node { id name }
            }
            pageInfo { hasNextPage endCursor }
          }
        }
        """
        pubs: list[dict] = []
        cursor = None
        while True:
            data = self.graphql(query, {"cursor": cursor})
            block = data["publications"]
            for edge in block["edges"]:
                pubs.append(edge["node"])
            if not block["pageInfo"]["hasNextPage"]:
                break
            cursor = block["pageInfo"]["endCursor"]
        self._publications_full_cache = pubs
        # Keep id cache in sync
        self._publication_ids_cache = [p["id"] for p in pubs]
        return pubs

    def publish_to_all_channels(self, product_gid: str) -> tuple[int, list[str]]:
        """Publish a product to every publication one at a time.

        One-at-a-time so a single channel's userError (e.g. Facebook approval
        required) does not fail the whole batch — others still succeed.

        Returns (published_count, per_channel_error_strings).
        """
        try:
            publications = self.get_all_publications()
        except Exception as e:
            # Most common cause: the app's Admin API access token lacks
            # `read_publications` / `write_publications` scope. Surface a
            # clear message so the user knows what to fix.
            hint = (
                "Could not list sales channels (publications). "
                "Most likely cause: your Shopify app needs "
                "'read_publications' and 'write_publications' scopes. "
                "Add them at Shopify admin → Settings → Apps and sales channels "
                "→ Develop apps → <your app> → Configure Admin API scopes, "
                "then re-install the app (generates a new token). "
                f"Underlying error: {e}"
            )
            return 0, [hint]

        if not publications:
            return 0, []

        mutation = """
        mutation Publish($id: ID!, $input: [PublicationInput!]!) {
          publishablePublish(id: $id, input: $input) {
            publishable { ... on Product { id } }
            userErrors { field message }
          }
        }
        """
        published = 0
        errors: list[str] = []
        for pub in publications:
            try:
                data = self.graphql(
                    mutation,
                    {"id": product_gid, "input": [{"publicationId": pub["id"]}]},
                )
                user_errors = data["publishablePublish"].get("userErrors", [])
                if user_errors:
                    msg = "; ".join(ue.get("message", "") for ue in user_errors)
                    errors.append(f"{pub['name']}: {msg}")
                else:
                    published += 1
            except Exception as e:
                errors.append(f"{pub['name']}: {e}")
        return published, errors


def client_from_env() -> ShopifyClient:
    from dotenv import load_dotenv
    load_dotenv()
    store = os.getenv("SHOPIFY_STORE", "").strip()
    token = os.getenv("SHOPIFY_ACCESS_TOKEN", "").strip()
    version = os.getenv("SHOPIFY_API_VERSION", "2024-10").strip()
    return ShopifyClient(store, token, version)
