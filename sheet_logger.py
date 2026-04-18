"""
Google Sheets logger — appends each upload outcome to a Google Sheet for audit.

Setup (one-time):
  1. Create a service account in Google Cloud Console and download its JSON key.
  2. Enable the "Google Sheets API" and "Google Drive API" on the project.
  3. Save the JSON as `service_account.json` in the project root.
  4. Share the target Google Sheet with the service account's email
     (format: <something>@<project>.iam.gserviceaccount.com).
  5. Put the sheet ID (from the URL) and the creds path in .env:
        GOOGLE_SHEETS_CREDENTIALS_PATH=service_account.json
        GOOGLE_SHEET_ID=<the long id between /d/ and /edit>

Non-blocking design: callers should log failures but NOT abort the upload flow.
"""

from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path
from typing import Optional

try:
    import gspread
    from google.oauth2.service_account import Credentials
except ImportError:  # pragma: no cover
    gspread = None
    Credentials = None


SCOPES = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
]

# Output columns always come first (left side), before the input template columns.
OUTPUT_COLS = [
    "timestamp",
    "status",
    "shopify_id",
    "shopify_handle",
    "shopify_url",
    "metafields_summary",
    "channels_published",
    "errors",
]


class SheetLoggerError(Exception):
    pass


class SheetLogger:
    """Writes rows to a Google Sheet. First call auto-writes headers if the sheet is blank."""

    def __init__(
        self,
        creds_path: str,
        sheet_id: str,
        worksheet_name: Optional[str] = None,
    ) -> None:
        if gspread is None:
            raise SheetLoggerError(
                "gspread not installed. Run: pip install gspread google-auth"
            )
        if not Path(creds_path).exists():
            raise SheetLoggerError(
                f"Service account key not found at '{creds_path}'. "
                "Set GOOGLE_SHEETS_CREDENTIALS_PATH in .env to the JSON key path."
            )

        creds = Credentials.from_service_account_file(creds_path, scopes=SCOPES)
        self.client = gspread.authorize(creds)
        try:
            self.sheet = self.client.open_by_key(sheet_id)
        except gspread.exceptions.APIError as e:
            raise SheetLoggerError(
                f"Could not open sheet {sheet_id}. Check the sheet is shared with "
                f"the service account email (see JSON client_email field). Original: {e}"
            )

        if worksheet_name:
            try:
                self.ws = self.sheet.worksheet(worksheet_name)
            except gspread.WorksheetNotFound:
                self.ws = self.sheet.sheet1
        else:
            self.ws = self.sheet.sheet1

        self.service_account_email = getattr(creds, "service_account_email", "")

    # ------------------------------------------------------------------
    # Headers
    # ------------------------------------------------------------------

    def _ensure_headers(self, input_columns: list[str]) -> list[str]:
        """If the sheet is empty, write header row. Return the effective header list."""
        existing = self.ws.row_values(1)
        if existing:
            return existing
        full_headers = OUTPUT_COLS + [c for c in input_columns if c not in OUTPUT_COLS]
        self.ws.update(range_name="A1", values=[full_headers])
        # Light formatting: bold header row
        try:
            self.ws.format("1:1", {"textFormat": {"bold": True}})
        except Exception:
            pass
        return full_headers

    # ------------------------------------------------------------------
    # Row building
    # ------------------------------------------------------------------

    @staticmethod
    def _build_output_values(outcome, store_domain: str) -> dict[str, str]:
        mf_summary = ""
        if outcome.metafields:
            ok_c = sum(1 for m in outcome.metafields if m.status == "ok")
            err_c = sum(1 for m in outcome.metafields if m.status == "error")
            mf_summary = f"{ok_c}/{len(outcome.metafields)} ok"
            if err_c:
                mf_summary += f" · {err_c} failed"

        errors: list[str] = []
        if outcome.product_error:
            errors.append(f"Product: {outcome.product_error}")
        for m in (outcome.metafields or []):
            if m.status == "error":
                errors.append(f"{m.namespace}.{m.key}: {m.detail}")
        for ce in getattr(outcome, "channels_errors", []) or []:
            errors.append(f"channels: {ce}")

        shopify_url = ""
        if outcome.shopify_id and store_domain:
            shopify_url = f"https://{store_domain}/admin/products/{outcome.shopify_id}"

        return {
            "timestamp":           datetime.now().isoformat(timespec="seconds"),
            "status":              outcome.status,
            "shopify_id":          str(outcome.shopify_id or ""),
            "shopify_handle":      outcome.handle or "",
            "shopify_url":         shopify_url,
            "metafields_summary":  mf_summary,
            "channels_published":  str(getattr(outcome, "channels_published", 0)),
            "errors":              " | ".join(errors),
        }

    # ------------------------------------------------------------------
    # Append
    # ------------------------------------------------------------------

    def append_outcomes(
        self,
        outcomes,
        input_rows: list[dict],
        store_domain: str,
    ) -> int:
        """Append one row per outcome. Returns number of rows written."""
        if not outcomes:
            return 0

        # Collect all input column names across rows (preserve order of first row)
        input_cols: list[str] = []
        seen = set()
        for row in input_rows:
            for k in row.keys():
                if k not in seen:
                    seen.add(k)
                    input_cols.append(k)

        headers = self._ensure_headers(input_cols)

        rows_to_append: list[list[str]] = []
        for outcome, row_data in zip(outcomes, input_rows):
            out_vals = self._build_output_values(outcome, store_domain)
            row: list[str] = []
            for h in headers:
                if h in out_vals:
                    row.append(out_vals[h])
                elif h in row_data:
                    val = row_data[h]
                    row.append("" if val is None else str(val))
                else:
                    row.append("")
            rows_to_append.append(row)

        self.ws.append_rows(rows_to_append, value_input_option="USER_ENTERED")
        return len(rows_to_append)


# ---------------------------------------------------------------------------
# Factory
# ---------------------------------------------------------------------------

def from_env() -> Optional[SheetLogger]:
    """Return a SheetLogger built from environment variables, or None if not configured."""
    from dotenv import load_dotenv
    load_dotenv()
    creds_path = os.getenv("GOOGLE_SHEETS_CREDENTIALS_PATH", "").strip()
    sheet_id   = os.getenv("GOOGLE_SHEET_ID", "").strip()
    worksheet  = os.getenv("GOOGLE_SHEET_WORKSHEET", "").strip() or None
    if not creds_path or not sheet_id:
        return None
    return SheetLogger(creds_path, sheet_id, worksheet)
