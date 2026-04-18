"""
Shopify Product Lister — Streamlit dashboard.

Run:  streamlit run app.py
"""

from __future__ import annotations

import io
import os

import pandas as pd
import streamlit as st
from dotenv import load_dotenv

from shopify_client import ShopifyClient
from main import validate_row, build_product_payload
from uploader import upload_row, UploadOutcome
from sheet_logger import from_env as _sheet_logger_from_env, SheetLoggerError

try:
    from plyer import notification as _plyer_notif
except Exception:
    _plyer_notif = None


load_dotenv()
STORE   = os.getenv("SHOPIFY_STORE", "").strip()
TOKEN   = os.getenv("SHOPIFY_ACCESS_TOKEN", "").strip()
VERSION = os.getenv("SHOPIFY_API_VERSION", "2024-10").strip()


# ---------------------------------------------------------------------------
# Page config + styling
# ---------------------------------------------------------------------------

st.set_page_config(
    page_title="Shopify Product Lister",
    page_icon="🛍️",
    layout="wide",
    initial_sidebar_state="expanded",
)


CSS = r"""
<style>
/* ---------- Fonts ---------- */
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap');

html, body, [class*="css"] {
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif !important;
    -webkit-font-smoothing: antialiased;
    color: #0f172a;
}

/* ---------- Hide Streamlit chrome ---------- */
header[data-testid="stHeader"]   { display: none !important; }
div[data-testid="stToolbar"]     { display: none !important; }
footer                            { display: none !important; }
#MainMenu                         { display: none !important; }
div[data-testid="stDecoration"]  { display: none !important; }

/* ---------- Page background ---------- */
[data-testid="stAppViewContainer"] {
    background: linear-gradient(180deg, #f8fafc 0%, #eef2ff 100%);
}

/* ---------- Main container width ---------- */
.block-container {
    padding-top: 1.5rem !important;
    padding-bottom: 3rem !important;
    max-width: 1180px !important;
}

/* ---------- Sidebar (permanent, cannot be hidden) ---------- */
[data-testid="stSidebar"] {
    background: #0f172a !important;
    border-right: 1px solid #1e293b !important;
    min-width: 288px !important;
    max-width: 320px !important;
    width: 300px !important;
    transform: none !important;
    visibility: visible !important;
    margin-left: 0 !important;
    position: relative !important;
}
[data-testid="stSidebar"][aria-expanded="false"] {
    transform: none !important;
    margin-left: 0 !important;
    visibility: visible !important;
    width: 300px !important;
    min-width: 288px !important;
}
/* Hide all sidebar collapse / expand toggle buttons */
[data-testid="stSidebarCollapseButton"],
[data-testid="stSidebarCollapsedControl"],
[data-testid="collapsedControl"],
[data-testid="stSidebar"] button[kind="header"],
[data-testid="stSidebar"] button[kind="headerNoPadding"],
[data-testid="stSidebarNavCollapseButton"] {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
}
/* Hide the resize handle so width can't be dragged to zero */
[data-testid="stSidebar"] > div:first-child > div:last-child[role="separator"] {
    display: none !important;
}
[data-testid="stSidebar"] * { color: #e2e8f0 !important; }
[data-testid="stSidebar"] h1,
[data-testid="stSidebar"] h2,
[data-testid="stSidebar"] h3 { color: #f8fafc !important; }
[data-testid="stSidebar"] .sidebar-brand {
    font-size: 1.4rem; font-weight: 800; letter-spacing: -0.3px;
    padding: 0.5rem 0 1.25rem; margin-bottom: 0.5rem;
    border-bottom: 1px solid #1e293b;
}
[data-testid="stSidebar"] .sb-item {
    display: flex; align-items: center; gap: 10px;
    padding: 8px 10px; border-radius: 8px; margin: 2px 0;
    color: #cbd5e1 !important; font-size: 0.92rem;
}
[data-testid="stSidebar"] .sb-item.active {
    background: #1e293b; color: #ffffff !important;
}
[data-testid="stSidebar"] .sb-section-title {
    font-size: 0.72rem; text-transform: uppercase; letter-spacing: 1.2px;
    color: #64748b !important; margin: 16px 0 6px; font-weight: 600;
}

/* ---------- HERO ---------- */
.hero {
    position: relative;
    padding: 32px 36px;
    border-radius: 20px;
    background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, #312e81 100%);
    color: #fff;
    overflow: hidden;
    margin-bottom: 24px;
    box-shadow: 0 20px 40px -20px rgba(30,27,75,0.5);
}
.hero::before {
    content: ""; position: absolute; top: -40%; right: -10%;
    width: 500px; height: 500px; border-radius: 50%;
    background: radial-gradient(circle, rgba(139,92,246,0.25) 0%, transparent 70%);
    pointer-events: none;
}
.hero::after {
    content: ""; position: absolute; bottom: -50%; left: 20%;
    width: 400px; height: 400px; border-radius: 50%;
    background: radial-gradient(circle, rgba(59,130,246,0.15) 0%, transparent 70%);
    pointer-events: none;
}
.hero-title {
    font-size: 2.2rem; font-weight: 800; margin: 0 0 8px 0;
    letter-spacing: -0.7px; position: relative; z-index: 2;
}
.hero-sub {
    font-size: 1.02rem; color: rgba(226,232,240,0.85); margin: 0;
    position: relative; z-index: 2; max-width: 640px;
}
.hero-row {
    display: flex; justify-content: space-between; align-items: center;
    gap: 16px; position: relative; z-index: 2;
}
.hero-badges {
    display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
}

/* ---------- Chips ---------- */
.chip {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 12px; border-radius: 999px;
    font-size: 0.82rem; font-weight: 500; letter-spacing: 0.2px;
    border: 1px solid transparent;
}
.chip-ok    { background: rgba(34,197,94,0.15);  color: #4ade80; border-color: rgba(34,197,94,0.4); }
.chip-warn  { background: rgba(234,179,8,0.15);  color: #fde047; border-color: rgba(234,179,8,0.4); }
.chip-err   { background: rgba(239,68,68,0.15);  color: #fca5a5; border-color: rgba(239,68,68,0.4); }
.chip-muted { background: rgba(148,163,184,0.2); color: #cbd5e1; border-color: rgba(148,163,184,0.3); }
.chip-dot {
    width: 8px; height: 8px; border-radius: 50%;
    animation: pulse 2s infinite;
}
.chip-ok .chip-dot   { background: #4ade80; }
.chip-err .chip-dot  { background: #fca5a5; animation: none; }

@keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50%      { opacity: 0.6; transform: scale(0.85); }
}

/* ---------- Light chips (used in page body) ---------- */
.chip-light-ok   { background: #d1fae5; color: #065f46; border-color: #a7f3d0; }
.chip-light-warn { background: #fef3c7; color: #78350f; border-color: #fde68a; }
.chip-light-err  { background: #fee2e2; color: #7f1d1d; border-color: #fecaca; }

/* ---------- Stepper (fixed at top — always visible while scrolling) ---------- */
.stepper-wrap {
    position: fixed;
    top: 10px;
    left: 316px;          /* sidebar width (300px) + 16px gap */
    right: 16px;
    z-index: 999;
    display: flex;
    justify-content: center;
    pointer-events: none; /* clicks pass through the wrap, but not the stepper itself */
}
.stepper-wrap .stepper {
    pointer-events: auto;
    width: 100%;
    max-width: 1148px;    /* matches .block-container minus its side padding */
    background: rgba(255,255,255,0.96);
    padding: 14px 22px; border-radius: 14px;
    box-shadow: 0 2px 4px rgba(15,23,42,0.06), 0 16px 36px -12px rgba(15,23,42,0.18);
    border: 1px solid #e2e8f0;
    backdrop-filter: saturate(1.2) blur(10px);
    -webkit-backdrop-filter: saturate(1.2) blur(10px);
}
.stepper {
    display: flex; align-items: center; justify-content: space-between;
    gap: 0;
}

/* Push main content down so it doesn't hide behind the fixed stepper */
.block-container {
    padding-top: 88px !important;
}

/* Narrow screens: keep the stepper a touch smaller */
@media (max-width: 900px) {
    .stepper-wrap { left: 12px; right: 12px; }
    .block-container { padding-top: 80px !important; }
}
.step {
    display: inline-flex; align-items: center; gap: 10px;
    flex-shrink: 0; white-space: nowrap;
}
.step-line {
    flex: 1; height: 2px; background: #e2e8f0;
    margin: 0 14px; min-width: 24px;
    border-radius: 2px;
}
.step-line.done { background: #10b981; }
.step-circle {
    width: 32px; height: 32px; border-radius: 50%;
    display: inline-flex; align-items: center; justify-content: center;
    font-weight: 700; font-size: 0.9rem;
    background: #e2e8f0; color: #64748b;
    flex-shrink: 0;
    transition: all 0.25s ease;
}
.step.active .step-circle {
    background: #4f46e5; color: #fff;
    box-shadow: 0 0 0 4px rgba(79,70,229,0.18);
}
.step.done .step-circle {
    background: #10b981; color: #fff;
}
.step-label {
    font-size: 0.9rem; font-weight: 500; color: #475569; letter-spacing: 0.1px;
}
.step.active .step-label { color: #1e293b; font-weight: 600; }
.step.done .step-label   { color: #047857; }

/* ---------- Card ---------- */
.card {
    background: #fff; border: 1px solid #e2e8f0; border-radius: 16px;
    padding: 24px 26px; margin-bottom: 20px;
    box-shadow: 0 1px 2px rgba(15,23,42,0.05), 0 4px 16px -4px rgba(15,23,42,0.06);
    transition: box-shadow 0.25s ease, transform 0.25s ease;
}
.card:hover { box-shadow: 0 4px 12px rgba(15,23,42,0.07), 0 12px 28px -8px rgba(15,23,42,0.08); }
.card-head  { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; }
.card-icon  {
    width: 36px; height: 36px; border-radius: 10px;
    display: inline-flex; align-items: center; justify-content: center;
    background: #eef2ff; color: #4f46e5; font-size: 1.2rem;
}
.card-title { font-size: 1.18rem; font-weight: 700; letter-spacing: -0.3px; margin: 0; color: #0f172a; }
.card-sub   { font-size: 0.9rem; color: #64748b; margin: 4px 0 16px; }

/* ---------- File uploader restyling ---------- */
[data-testid="stFileUploader"] section {
    border: 2px dashed #c7d2fe !important;
    background: #fafbff !important;
    border-radius: 14px !important;
    padding: 28px !important;
    transition: all 0.22s ease;
}
[data-testid="stFileUploader"] section:hover {
    border-color: #818cf8 !important; background: #f5f7ff !important;
    transform: translateY(-1px);
}
[data-testid="stFileUploader"] section small { color: #64748b !important; }
[data-testid="stFileUploader"] button {
    background: #4f46e5 !important; color: #fff !important;
    border: none !important; border-radius: 10px !important;
    padding: 8px 18px !important; font-weight: 600 !important;
    box-shadow: 0 1px 2px rgba(79,70,229,0.2) !important;
}
[data-testid="stFileUploader"] button:hover { background: #4338ca !important; }

/* Hide the native X / delete on the uploaded file chip — use our Close button instead */
[data-testid="stFileUploaderDeleteBtn"],
[data-testid="stFileUploaderFile"] button[aria-label*="emove" i],
[data-testid="stFileUploaderFile"] button[title*="emove" i],
[data-testid="stFileUploaderFileData"] button,
[data-testid="stFileUploader"] [kind="icon"],
[data-testid="stFileUploader"] [data-testid="stBaseButton-headerNoPadding"],
[data-testid="stFileUploader"] button[aria-label*="lose" i] {
    display: none !important;
    visibility: hidden !important;
    width: 0 !important;
    pointer-events: none !important;
}

/* ---------- Buttons (main area) ---------- */
.stButton > button {
    border-radius: 10px !important;
    padding: 0.6rem 1.2rem !important;
    font-weight: 600 !important;
    font-size: 0.94rem !important;
    transition: all 0.18s ease !important;
    border: 1px solid #e2e8f0 !important;
    background: #ffffff !important;
    color: #1e293b !important;
    letter-spacing: 0.1px;
}
.stButton > button * { color: #1e293b !important; }
.stButton > button:hover {
    transform: translateY(-1px);
    box-shadow: 0 4px 12px -2px rgba(15,23,42,0.12);
    border-color: #c7d2fe !important;
    background: #f8fafc !important;
}
.stButton > button[kind="primary"],
.stButton > button[data-testid="baseButton-primary"] {
    background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%) !important;
    color: #fff !important; border: none !important;
    box-shadow: 0 4px 12px -2px rgba(79,70,229,0.4) !important;
}
.stButton > button[kind="primary"] *,
.stButton > button[data-testid="baseButton-primary"] * { color: #fff !important; }
.stButton > button[kind="primary"]:hover,
.stButton > button[data-testid="baseButton-primary"]:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 20px -4px rgba(79,70,229,0.5) !important;
    background: linear-gradient(135deg, #4338ca 0%, #6d28d9 100%) !important;
}

/* ---------- Buttons (sidebar — dark themed) ---------- */
[data-testid="stSidebar"] .stButton > button {
    background: #1e293b !important;
    color: #e2e8f0 !important;
    border: 1px solid #334155 !important;
}
[data-testid="stSidebar"] .stButton > button * { color: #e2e8f0 !important; }
[data-testid="stSidebar"] .stButton > button:hover {
    background: #334155 !important;
    border-color: #4f46e5 !important;
    color: #ffffff !important;
}

/* ---------- Download button ---------- */
.stDownloadButton > button {
    background: #10b981 !important; color: #fff !important;
    border: none !important; border-radius: 10px !important;
    padding: 0.6rem 1.2rem !important; font-weight: 600 !important;
}
.stDownloadButton > button * { color: #fff !important; }
.stDownloadButton > button:hover { background: #059669 !important; }

/* ---------- Metrics ---------- */
[data-testid="stMetric"] {
    background: #ffffff; padding: 14px 18px;
    border-radius: 12px; border: 1px solid #e2e8f0;
    box-shadow: 0 1px 2px rgba(15,23,42,0.04);
}
[data-testid="stMetricLabel"] {
    color: #64748b !important; font-weight: 500 !important;
    font-size: 0.8rem !important; letter-spacing: 0.5px;
    text-transform: uppercase;
}
[data-testid="stMetricValue"] {
    font-size: 1.75rem !important; font-weight: 700 !important;
    color: #0f172a !important; letter-spacing: -0.5px;
}

/* ---------- Progress bar ---------- */
.stProgress > div > div > div > div {
    background: linear-gradient(90deg, #4f46e5, #7c3aed) !important;
}
.stProgress > div > div { border-radius: 6px !important; }

/* ---------- Dataframe ---------- */
[data-testid="stDataFrame"] {
    border-radius: 12px; overflow: hidden;
    border: 1px solid #e2e8f0;
    box-shadow: 0 1px 2px rgba(15,23,42,0.04);
}

/* ---------- Expander ---------- */
[data-testid="stExpander"] {
    border-radius: 12px !important; border: 1px solid #e2e8f0 !important;
    background: #ffffff !important;
}
[data-testid="stExpander"] summary {
    padding: 12px 16px !important; font-weight: 500 !important;
}
[data-testid="stExpander"] summary:hover { background: #f8fafc !important; }

/* ---------- Alerts ---------- */
.stAlert { border-radius: 12px !important; border-left-width: 4px !important; }

/* ---------- Dividers ---------- */
hr { border: 0 !important; border-top: 1px solid #e2e8f0 !important; margin: 8px 0 !important; }

/* ---------- Status badges ---------- */
.badge {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 3px 10px; border-radius: 999px; font-size: 0.78rem;
    font-weight: 600; letter-spacing: 0.2px;
}
.badge-ok    { background: #d1fae5; color: #065f46; }
.badge-warn  { background: #fef3c7; color: #78350f; }
.badge-err   { background: #fee2e2; color: #7f1d1d; }

/* ---------- Empty state ---------- */
.empty-state {
    text-align: center; padding: 48px 24px;
    border: 2px dashed #e2e8f0; border-radius: 16px;
    background: #fafbff;
}
.empty-state .empty-icon {
    font-size: 3rem; margin-bottom: 8px; opacity: 0.7;
}
.empty-state .empty-title { font-weight: 600; color: #334155; margin-bottom: 4px; }
.empty-state .empty-sub   { color: #64748b; font-size: 0.92rem; }
</style>
"""

st.markdown(CSS, unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# Session state
# ---------------------------------------------------------------------------

for k, default in [
    ("df", None),
    ("filename", None),
    ("validation", None),
    ("upload_results", None),
    ("confirm_upload", False),
    ("uploader_key", 0),
    ("pending_balloons", False),
]:
    if k not in st.session_state:
        st.session_state[k] = default

def fire_confetti() -> None:
    """Fire a short corner-burst confetti animation using canvas-confetti
    in the parent document (escapes the iframe sandbox via window.parent)."""
    import streamlit.components.v1 as _components
    _components.html(
        """
        <script>
        (function () {
            const w = window.parent;
            const d = w.document;
            function fire() {
                if (typeof w.confetti !== 'function') return;
                const end = Date.now() + 900;
                (function frame() {
                    w.confetti({
                        particleCount: 4, angle: 60,  spread: 55,
                        startVelocity: 45, scalar: 0.75,
                        origin: { x: 0.02, y: 0.9 },
                    });
                    w.confetti({
                        particleCount: 4, angle: 120, spread: 55,
                        startVelocity: 45, scalar: 0.75,
                        origin: { x: 0.98, y: 0.9 },
                    });
                    if (Date.now() < end) w.requestAnimationFrame(frame);
                }());
            }
            if (typeof w.confetti === 'undefined') {
                const s = d.createElement('script');
                s.src = 'https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js';
                s.onload = fire;
                d.head.appendChild(s);
            } else {
                fire();
            }
        })();
        </script>
        """,
        height=0,
    )


# Fire confetti on the render AFTER upload completes (the rerun was cutting
# st.balloons() off previously). Consumed and reset here.
if st.session_state.pending_balloons:
    fire_confetti()
    st.session_state.pending_balloons = False


def _reset_all() -> None:
    """Reset the whole flow: clear data, validation, results, and the file uploader widget."""
    st.session_state.df = None
    st.session_state.filename = None
    st.session_state.validation = None
    st.session_state.upload_results = None
    st.session_state.confirm_upload = False
    # Bumping the uploader key forces Streamlit to discard the previous file_uploader state.
    st.session_state.uploader_key = st.session_state.uploader_key + 1


# ---------------------------------------------------------------------------
# Client
# ---------------------------------------------------------------------------

@st.cache_resource(show_spinner="Connecting to Shopify…")
def get_client() -> ShopifyClient | None:
    if not STORE or not TOKEN:
        return None
    client = ShopifyClient(STORE, TOKEN, VERSION)
    client.load_metafield_definitions()
    return client


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def desktop_notify(title: str, message: str) -> None:
    if _plyer_notif is None:
        return
    try:
        _plyer_notif.notify(
            title=title, message=message,
            app_name="Shopify Lister", timeout=6,
        )
    except Exception:
        pass


@st.cache_data(show_spinner=False)
def _read_template_bytes(mtime: float) -> bytes:
    """Read the template bytes. Keyed on mtime so regenerating busts the cache."""
    from pathlib import Path
    return Path("products_template.xlsx").read_bytes()


def get_template_bytes() -> bytes:
    """Return xlsx bytes for the product importer template, regenerating if missing."""
    from pathlib import Path
    path = Path("products_template.xlsx")
    if not path.exists():
        from create_template import create_template as _gen
        _gen()
    return _read_template_bytes(path.stat().st_mtime)


def load_excel(uploaded) -> pd.DataFrame:
    """Read the user-facing 'Products' sheet. Falls back to first sheet for older templates."""
    try:
        df = pd.read_excel(uploaded, sheet_name="Products", dtype=str)
    except (ValueError, KeyError):
        # Older template or unknown sheet name → read first sheet
        uploaded.seek(0) if hasattr(uploaded, "seek") else None
        df = pd.read_excel(uploaded, dtype=str)
    df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]
    df = df.dropna(how="all").reset_index(drop=True)
    # Drop legacy notes row (italic hint row) if present
    if not df.empty:
        first = str(df.iloc[0].get("product_name", "")).lower()
        if "required" in first[:20]:
            df = df.iloc[1:].reset_index(drop=True)
    return df


def current_step() -> int:
    if st.session_state.df is None:
        return 1
    if st.session_state.upload_results:
        return 4
    if st.session_state.validation is not None:
        if all(not r["issues"] for r in st.session_state.validation):
            return 3
        return 2
    return 2


def stepper_html() -> str:
    steps = [("Upload", 1), ("Validate", 2), ("Upload to Shopify", 3), ("Results", 4)]
    cur = current_step()
    parts = ['<div class="stepper">']
    for i, (name, n) in enumerate(steps):
        cls = "step"
        if n < cur:
            cls += " done"
        elif n == cur:
            cls += " active"
        icon = "✓" if n < cur else str(n)
        parts.append(
            f'<div class="{cls}">'
            f'<div class="step-circle">{icon}</div>'
            f'<div class="step-label">{name}</div>'
            f'</div>'
        )
        if i < len(steps) - 1:
            line_cls = "step-line done" if n < cur else "step-line"
            parts.append(f'<div class="{line_cls}"></div>')
    parts.append('</div>')
    return "".join(parts)


# ---------------------------------------------------------------------------
# Sidebar
# ---------------------------------------------------------------------------

with st.sidebar:
    st.markdown('<div class="sidebar-brand">🛍️ Product Lister</div>', unsafe_allow_html=True)

    connected = bool(STORE and TOKEN)
    if connected:
        st.markdown(
            f'<span class="chip chip-ok"><span class="chip-dot"></span>{STORE}</span>',
            unsafe_allow_html=True,
        )
    else:
        st.markdown(
            '<span class="chip chip-err"><span class="chip-dot"></span>Not configured</span>',
            unsafe_allow_html=True,
        )

    st.markdown('<div class="sb-section-title">Workflow</div>', unsafe_allow_html=True)
    steps = [("📄 Upload Excel", 1), ("🔍 Validate", 2), ("🚀 Upload to Shopify", 3), ("📊 Results", 4)]
    cur = current_step()
    for label, n in steps:
        cls = "sb-item active" if n == cur else "sb-item"
        prefix = "✓ " if n < cur else ""
        st.markdown(f'<div class="{cls}">{prefix}{label}</div>', unsafe_allow_html=True)

    st.markdown('<div class="sb-section-title">Quick actions</div>', unsafe_allow_html=True)
    if st.button("🔄 Reset session", use_container_width=True):
        for key in ("df", "filename", "validation", "upload_results", "confirm_upload"):
            st.session_state[key] = None if key != "confirm_upload" else False
        st.rerun()

    st.markdown('<div class="sb-section-title">Template</div>', unsafe_allow_html=True)
    try:
        st.download_button(
            "📥 Download the Product Importer Template",
            data=get_template_bytes(),
            file_name="products_template.xlsx",
            mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            use_container_width=True,
            key="sidebar_template_download",
        )
    except Exception as _e:
        st.caption(f"Template unavailable: {_e}")

    st.markdown('<div class="sb-section-title">Help</div>', unsafe_allow_html=True)
    st.markdown(
        '<div style="font-size:0.85rem; line-height:1.6; color:#94a3b8;">'
        '<div style="margin-bottom:6px;">• Fill the template, then upload it in Step 1</div>'
        '<div style="margin-bottom:6px;">• Product references use <strong style="color:#cbd5e1;">handles</strong> (URL slugs), comma-separated</div>'
        '<div style="margin-bottom:6px;">• Validation runs before any write</div>'
        '<div>• Desktop toast fires when a batch finishes</div>'
        '</div>',
        unsafe_allow_html=True,
    )

    st.markdown('<div class="sb-section-title">Info</div>', unsafe_allow_html=True)
    st.markdown(
        f'<div style="font-size:0.8rem; color:#94a3b8;">'
        f'API: {VERSION}<br>Definitions cached locally'
        f'</div>',
        unsafe_allow_html=True,
    )


# ---------------------------------------------------------------------------
# Hero
# ---------------------------------------------------------------------------

status_chip = (
    f'<span class="chip chip-ok"><span class="chip-dot"></span>{STORE}</span>'
    if (STORE and TOKEN)
    else '<span class="chip chip-err"><span class="chip-dot"></span>Not configured</span>'
)

df_count = len(st.session_state.df) if st.session_state.df is not None else 0
file_chip = (
    f'<span class="chip chip-muted">📄 {st.session_state.filename or "—"} · {df_count} rows</span>'
    if st.session_state.df is not None
    else '<span class="chip chip-muted">No file loaded</span>'
)

st.markdown(
    f"""
    <div class="hero">
      <div class="hero-row">
        <div>
          <p class="hero-title">🛍️ Shopify Product Lister</p>
          <p class="hero-sub">Bulk-upload products from Excel to Shopify, with typed metafields, handle resolution, and per-row validation.</p>
        </div>
        <div class="hero-badges">
          {status_chip}
          {file_chip}
        </div>
      </div>
    </div>
    """,
    unsafe_allow_html=True,
)


# ---------------------------------------------------------------------------
# Stepper (sticky — always visible at top while scrolling)
# ---------------------------------------------------------------------------

st.markdown(f'<div class="stepper-wrap">{stepper_html()}</div>', unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# STEP 1 — Upload
# ---------------------------------------------------------------------------

st.markdown(
    '<div class="card"><div class="card-head">'
    '<div class="card-icon">📄</div>'
    '<div><p class="card-title">Step 1 · Upload Excel</p>'
    '<p class="card-sub" style="margin:0;">Drop your products Excel below, or click to browse. We support .xlsx files up to 200MB.</p></div>'
    '</div>',
    unsafe_allow_html=True,
)

uploaded = st.file_uploader(
    "Excel file",
    type=["xlsx"],
    label_visibility="collapsed",
    key=f"uploader_{st.session_state.uploader_key}",
)

if uploaded is not None and uploaded.name != st.session_state.filename:
    try:
        df = load_excel(uploaded)
        st.session_state.df = df
        st.session_state.filename = uploaded.name
        st.session_state.validation = None
        st.session_state.upload_results = None
        st.toast(f"Loaded {len(df)} product(s) from {uploaded.name}", icon="✅")
        st.rerun()
    except Exception as e:
        st.error(f"Could not read Excel: {e}")
        st.session_state.df = None
        st.session_state.filename = None

# If a file is loaded, show a file-chip + explicit Close button.
if st.session_state.df is not None:
    fc1, fc2 = st.columns([4, 1])
    with fc1:
        st.markdown(
            f'<div style="display:flex; align-items:center; gap:10px; padding:10px 14px; '
            f'background:#f1f5ff; border:1px solid #c7d2fe; border-radius:10px; '
            f'font-size:0.92rem; color:#1e293b; margin-top:8px;">'
            f'<span>📄</span><strong>{st.session_state.filename}</strong>'
            f'<span style="color:#64748b;">· {len(st.session_state.df)} row(s) loaded</span>'
            f'</div>',
            unsafe_allow_html=True,
        )
    with fc2:
        st.markdown('<div style="margin-top:8px;"></div>', unsafe_allow_html=True)
        if st.button("Close file", use_container_width=True, key="close_file_btn"):
            _reset_all()
            st.toast("File closed. Starting over.", icon="↩️")
            st.rerun()

st.markdown('</div>', unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# Empty state (no file) — stop here
# ---------------------------------------------------------------------------

if st.session_state.df is None:
    st.markdown(
        """
        <div class="empty-state">
          <div class="empty-icon">📦</div>
          <div class="empty-title">No Excel loaded yet</div>
          <div class="empty-sub">Upload a file to preview rows, run validation, and upload to Shopify.</div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    st.stop()


# ---------------------------------------------------------------------------
# Summary card (after file load)
# ---------------------------------------------------------------------------

df: pd.DataFrame = st.session_state.df
mf_cols = [c for c in df.columns if c.startswith("metafield_")]

st.markdown(
    '<div class="card"><div class="card-head">'
    '<div class="card-icon">📊</div>'
    f'<div><p class="card-title">File summary</p>'
    f'<p class="card-sub" style="margin:0;">{st.session_state.filename}</p></div>'
    '</div>',
    unsafe_allow_html=True,
)
c1, c2, c3, c4 = st.columns(4)
c1.metric("Products", len(df))
c2.metric("Columns", len(df.columns))
c3.metric("Metafield columns", len(mf_cols))
c4.metric("Variant options", sum(1 for v in df.get("option_values", []) if isinstance(v, str) and v.strip()))

with st.expander(f"🔍 Preview rows (showing up to 20)", expanded=False):
    st.dataframe(df.head(20), use_container_width=True, hide_index=False)

st.markdown('</div>', unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# STEP 2 — Validate
# ---------------------------------------------------------------------------

st.markdown(
    '<div class="card"><div class="card-head">'
    '<div class="card-icon">🔍</div>'
    '<div><p class="card-title">Step 2 · Validate (read-only)</p>'
    '<p class="card-sub" style="margin:0;">Checks required fields, variant consistency, and resolves every product/metaobject handle against your live store. No writes.</p></div>'
    '</div>',
    unsafe_allow_html=True,
)

vc1, vc2 = st.columns([1, 3])
with vc1:
    run_validate = st.button("🔍 Run pre-flight checks", type="primary", use_container_width=True)
with vc2:
    st.caption("Detects unresolved handles, bad statuses, SKU/weight mismatches before any upload.")

if run_validate:
    client = get_client()
    if client is None:
        st.error("Shopify credentials not set. Fill `.env` and restart.")
    else:
        progress = st.progress(0.0, text="Validating…")
        status_line = st.empty()
        results = []
        for idx, row in df.iterrows():
            name = str(row.get("product_name", "") or "").strip() or f"Row {idx + 2}"
            status_line.caption(f"Checking **{name}** …")
            issues = validate_row(row, idx, client)
            results.append({"row": idx + 2, "product": name, "issues": issues})
            progress.progress((idx + 1) / len(df), text=f"Validated {idx + 1}/{len(df)}")
        progress.empty(); status_line.empty()
        st.session_state.validation = results
        ok_count = sum(1 for r in results if not r["issues"])
        err_count = len(results) - ok_count
        if err_count == 0:
            st.toast(f"All {ok_count} rows valid!", icon="🎉")
        else:
            st.toast(f"{err_count} row(s) need attention", icon="⚠️")
        desktop_notify("Validation complete", f"{ok_count} OK · {err_count} with issues")
        st.rerun()

if st.session_state.validation is not None:
    results = st.session_state.validation
    ok_count = sum(1 for r in results if not r["issues"])
    err_count = len(results) - ok_count

    k1, k2, k3 = st.columns(3)
    k1.metric("Valid", ok_count)
    k2.metric("With issues", err_count)
    k3.metric("Total rows", len(results))

    def fmt_status(issues):
        return "✅ OK" if not issues else f"⚠️ {len(issues)} issue(s)"

    table_rows = [
        {
            "Row": r["row"],
            "Product": r["product"],
            "Status": fmt_status(r["issues"]),
            "Issues": "  ·  ".join(r["issues"]) if r["issues"] else "—",
        }
        for r in results
    ]
    res_df = pd.DataFrame(table_rows)
    st.dataframe(
        res_df, use_container_width=True, hide_index=True,
        column_config={
            "Row":     st.column_config.NumberColumn(width="small"),
            "Product": st.column_config.TextColumn(width="medium"),
            "Status":  st.column_config.TextColumn(width="small"),
            "Issues":  st.column_config.TextColumn(width="large"),
        },
    )

    if err_count:
        with st.expander(f"📋 See {err_count} row(s) with issues", expanded=False):
            for r in results:
                if not r["issues"]:
                    continue
                st.markdown(f"**Row {r['row']} — {r['product']}**")
                for issue in r["issues"]:
                    st.markdown(f"- <span class='badge badge-err'>{issue}</span>", unsafe_allow_html=True)

st.markdown('</div>', unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# STEP 3 — Upload
# ---------------------------------------------------------------------------

st.markdown(
    '<div class="card"><div class="card-head">'
    '<div class="card-icon">🚀</div>'
    '<div><p class="card-title">Step 3 · Upload to Shopify</p>'
    '<p class="card-sub" style="margin:0;">Creates products via REST, then sets typed metafields via GraphQL. Confirmation required.</p></div>'
    '</div>',
    unsafe_allow_html=True,
)

val = st.session_state.validation
if val is None:
    st.info("ℹ️ Run validation first to unlock the upload.")
    upload_ready = False
else:
    err_count = sum(1 for r in val if r["issues"])
    if err_count:
        st.warning(f"⚠️ {err_count} row(s) have issues. Fix the Excel and re-validate before uploading.")
        upload_ready = False
    else:
        st.success(f"✅ All {len(val)} row(s) are valid and ready to upload.")
        upload_ready = True


@st.dialog("Confirm upload")
def _confirm_upload_dialog():
    st.markdown(f"### Create {len(df)} product(s)?")
    st.markdown(f"Target store: **{STORE}**")
    st.write("")
    st.caption("First 3 products:")
    for _, r in df.head(3).iterrows():
        st.markdown(f"- {r.get('product_name', '?')}")
    if len(df) > 3:
        st.caption(f"… and {len(df) - 3} more.")
    st.write("")
    st.warning("⚠️ This will create products live. Cannot be undone automatically.")
    col_a, col_b = st.columns(2)
    if col_a.button("Cancel", use_container_width=True):
        st.rerun()
    if col_b.button("🚀 Yes, upload now", type="primary", use_container_width=True):
        st.session_state.confirm_upload = True
        st.rerun()


uc1, uc2 = st.columns([1, 3])
with uc1:
    upload_clicked = st.button(
        "🚀 Upload to Shopify",
        type="primary",
        use_container_width=True,
        disabled=not upload_ready,
    )
with uc2:
    if upload_ready:
        st.caption(f"Ready to create **{len(df)}** products in **{STORE}**.")
    else:
        st.caption("Complete validation with no issues to enable upload.")

if upload_clicked and upload_ready:
    _confirm_upload_dialog()

if st.session_state.get("confirm_upload"):
    st.session_state.confirm_upload = False
    client = get_client()
    progress = st.progress(0.0, text="Uploading…")
    status_area = st.empty()
    outcomes: list[UploadOutcome] = []
    for idx, row in df.iterrows():
        try:
            payload = build_product_payload(row)["product"]
        except ValueError as ve:
            outcomes.append(UploadOutcome(
                row_index=idx + 2,
                product_name=str(row.get("product_name", "") or ""),
                status="error",
                product_error=str(ve),
            ))
        else:
            outcome = upload_row(row, idx + 2, payload, client, STORE, TOKEN, VERSION)
            outcomes.append(outcome)
        status_area.caption(f"🔄 {idx + 1}/{len(df)} · **{outcomes[-1].product_name}** → {outcomes[-1].status}")
        progress.progress((idx + 1) / len(df), text=f"Uploaded {idx + 1}/{len(df)}")
    progress.empty(); status_area.empty()
    st.session_state.upload_results = outcomes

    # --- Log to Google Sheet (non-blocking) -------------------------------
    st.session_state.sheet_log_status = None
    try:
        sheet_logger = _sheet_logger_from_env()
        if sheet_logger is not None:
            input_rows = [df.iloc[i].to_dict() for i in range(len(df))]
            written = sheet_logger.append_outcomes(outcomes, input_rows, STORE)
            st.session_state.sheet_log_status = ("ok", f"Logged {written} row(s) to Google Sheet")
            st.toast(f"Logged {written} row(s) to Google Sheet", icon="📊")
        else:
            st.session_state.sheet_log_status = ("skipped", "GOOGLE_SHEET_ID not set — sheet logging skipped")
    except SheetLoggerError as _sle:
        st.session_state.sheet_log_status = ("error", str(_sle))
        st.toast("Sheet logging failed (see Results card)", icon="⚠️")
    except Exception as _oe:
        st.session_state.sheet_log_status = ("error", f"Sheet logging error: {_oe}")
        st.toast("Sheet logging failed (see Results card)", icon="⚠️")

    s = sum(1 for o in outcomes if o.status == "success")
    p = sum(1 for o in outcomes if o.status == "partial")
    e = sum(1 for o in outcomes if o.status == "error")
    # Fire balloons whenever anything was actually created in Shopify.
    # Using session_state so the animation survives the upcoming st.rerun().
    any_created = any(o.shopify_id for o in outcomes)
    if any_created:
        st.session_state.pending_balloons = True
    if s and not e and not p:
        st.toast(f"All {s} products created!", icon="🎉")
    elif e and not any_created:
        st.toast(f"{e} product(s) failed", icon="❌")
    else:
        st.toast(f"{s + p} created · {e} failed", icon="🎉" if any_created else "⚠️")
    desktop_notify("Upload complete", f"{s} created · {p} partial · {e} failed")
    st.rerun()

st.markdown('</div>', unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# STEP 4 — Results
# ---------------------------------------------------------------------------

if st.session_state.upload_results:
    outcomes: list[UploadOutcome] = st.session_state.upload_results
    s = sum(1 for o in outcomes if o.status == "success")
    p = sum(1 for o in outcomes if o.status == "partial")
    e = sum(1 for o in outcomes if o.status == "error")

    st.markdown(
        '<div class="card"><div class="card-head">'
        '<div class="card-icon">📊</div>'
        '<div><p class="card-title">Step 4 · Results</p>'
        '<p class="card-sub" style="margin:0;">Per-product outcomes including metafield status.</p></div>'
        '</div>',
        unsafe_allow_html=True,
    )

    k1, k2, k3, k4 = st.columns(4)
    k1.metric("✓ Created", s)
    k2.metric("⚠ Partial", p)
    k3.metric("✗ Failed", e)
    k4.metric("Total", len(outcomes))

    # Google Sheet log status
    log_status = st.session_state.get("sheet_log_status")
    if log_status:
        kind, msg = log_status
        if kind == "ok":
            st.success(f"📊 Google Sheet: {msg}")
        elif kind == "skipped":
            st.info(f"📊 Google Sheet: {msg}")
        else:
            st.error(f"📊 Google Sheet: {msg}")

    rows = []
    for o in outcomes:
        mf_summary = ""
        if o.metafields:
            ok_c = sum(1 for m in o.metafields if m.status == "ok")
            mf_summary = f"{ok_c}/{len(o.metafields)} ok"
        chan_summary = str(getattr(o, "channels_published", 0))
        if getattr(o, "channels_errors", []):
            chan_summary += f" · {len(o.channels_errors)} err"
        status_label = {"success": "✅ Success", "partial": "⚠️ Partial", "error": "❌ Failed"}.get(o.status, o.status)
        rows.append({
            "Row": o.row_index,
            "Product": o.product_name,
            "Status": status_label,
            "Shopify ID": o.shopify_id or "—",
            "Handle": o.handle or "—",
            "Category": getattr(o, "category_set", None) or "—",
            "Metafields": mf_summary or "—",
            "Channels": chan_summary,
            "Error": o.product_error or "—",
        })
    results_df = pd.DataFrame(rows)
    st.dataframe(results_df, use_container_width=True, hide_index=True)

    # Drill-down for non-clean outcomes
    non_clean = [o for o in outcomes if o.status != "success"]
    if non_clean:
        st.markdown('**Details for non-success rows:**')
        for o in non_clean:
            with st.expander(f"{o.product_name} — {o.status}", expanded=False):
                if o.product_error:
                    st.error(f"Product error: {o.product_error}")
                if o.metafields:
                    mf_df = pd.DataFrame([
                        {
                            "namespace.key": f"{m.namespace}.{m.key}",
                            "status": m.status,
                            "detail": m.detail,
                        }
                        for m in o.metafields
                    ])
                    st.dataframe(mf_df, use_container_width=True, hide_index=True)
                if getattr(o, "channels_errors", []):
                    st.markdown("**Sales channel errors:**")
                    chan_df = pd.DataFrame([{"channel error": c} for c in o.channels_errors])
                    st.dataframe(chan_df, use_container_width=True, hide_index=True)
                if getattr(o, "category_errors", []):
                    st.markdown("**Category errors:**")
                    cat_df = pd.DataFrame([{"category error": c} for c in o.category_errors])
                    st.dataframe(cat_df, use_container_width=True, hide_index=True)

    # Download button
    buffer = io.BytesIO()
    results_df.to_excel(buffer, index=False, engine="openpyxl")
    st.download_button(
        "📥 Download upload_results.xlsx",
        data=buffer.getvalue(),
        file_name="upload_results.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )

    st.markdown('</div>', unsafe_allow_html=True)
