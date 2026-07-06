"""
Generates a pre-formatted Excel template for the Shopify Product Lister.
Run:  python create_template.py [--brand saadaa|weave]
"""

import argparse
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

# ---------------------------------------------------------------------------
# SAADAA columns (original, unchanged)
# ---------------------------------------------------------------------------
COLUMNS_SAADAA = [
    # (header, width, note)
    ("product_name",     28, "Required. Product title as shown in Shopify."),
    ("description",      40, "HTML or plain-text product description."),
    ("tags",             30, "Comma-separated. e.g.  cotton, summer, sale"),
    ("product_type",     20, "e.g.  T-Shirts, Hoodies"),
    ("vendor",           20, "Brand/vendor name (optional)."),
    ("option_name",      16, "Variant option label. e.g.  Size  or  Color"),
    ("option_values",    38, "Comma-separated values. e.g.  XS,S,M,L,XL,2XL,3XL,4XL"),
    ("variant_weights",   42, "Per-variant weights in grams.\ne.g.  S:140,M:160,L:180,XL:200,2XL:220  (or 0.140,0.160,… — auto-converts from kg)"),
    ("base_price",        16, "Base (selling) price.\nSingle: 29.99   OR   per-variant: XS:19.99,M:24.99"),
    ("compare_at_price",  20, "Optional 'Compare at' / MSRP price (shown struck-through).\nSingle: 39.99   OR   per-variant: XS:29.99,M:34.99"),
    ("meta_description",  50, "SEO meta description (max ~160 chars recommended)."),

    # ---- Product metafields (namespace: custom) --------------------------
    # Naming pattern: metafield_<namespace>.<key>
    # Types are auto-resolved from Shopify metafield definitions at upload time.
    ("metafield_custom.size_chart_note",       40, "Rich text. Plain text or HTML; will be wrapped into Shopify rich-text JSON."),
    ("metafield_custom.data_sizing_id_kiwi",   22, "Multi-line text. External sizing-tool ID (optional)."),
    ("metafield_custom.category_filter_name",  26, "Single-line text. e.g.  Flowy Camisole Top"),
    ("metafield_custom.style_with_product",    38, "List of product handles (slugs), comma-separated.\ne.g.  women-jade-palazzo-pant, women-mint-night-pants"),
    ("metafield_custom.product_variant_name",  22, "Single-line text. e.g.  Jade"),
    ("metafield_custom.product_variants",      38, "List of product handles, comma-separated.\ne.g.  women-black-camisole, women-white-camisole"),
    ("metafield_custom.product_variant_value", 24, "Single-line text. e.g.  rgb(167,188,169)"),
    ("metafield_custom.product_specification", 30, "Metaobject handle (single). e.g.  women-flowy-camisole-top-spec"),
]

# ---------------------------------------------------------------------------
# WEAVE columns
# ---------------------------------------------------------------------------
COLUMNS_WEAVE = [
    ("product_name",    28, "Required. Product title."),
    ("description",     40, "Body text/HTML. Footer auto-appended at upload."),
    ("tags",            30, "Comma-separated, e.g. summer sorbet, kaftan"),
    ("product_type",    20, "Optional. e.g. Everyday Essentials (often left blank)."),
    ("vendor",          20, "We'ave By Shubhkari"),
    ("option1_name",    14, "First option label. Use: Size"),
    ("option1_values",  28, "e.g. XS,S,M,L,XL,XXL,3XL  or  Free-Size"),
    ("option2_name",    14, "Second option label. Use: Fabric"),
    ("option2_values",  24, "One fabric per product, e.g. Poplin / Denim / Cotton Yarn"),
    ("variant_weights", 42, "Grams per size, e.g. XS:200,S:210 (decimals auto-convert from kg)."),
    ("base_price",      16, "Selling price. Single 1399 or per-size XS:1399,M:1499."),
    ("compare_at_price",20, "Optional MSRP."),
    ("meta_description",50, "SEO description (~160 chars)."),
    ("sku",             22, "One SKU per product, applied to every size, e.g. WE-EE-064-WHITE. May be left blank."),
    # ---- Product metafields (custom namespace) — discovered from the live weave store ----
    # Only text-settable metafields are included here. The store's other metafields are set in
    # Shopify admin, not the uploader: Washing Care (page reference), Size chart (file reference),
    # Color/Image swatches (metaobject refs), and the shopify.* / app-managed (discovery, reviews) fields.
    ("metafield_custom.shipping_information", 44, "Multi-line text. Shipping info shown on the product page."),
    ("metafield_custom.return_exchange",      44, "Multi-line text. Return & exchange policy."),
]

# ---------------------------------------------------------------------------
# Sample data (saadaa only)
# ---------------------------------------------------------------------------
SAMPLE_DATA = [
    [
        "Women Jade Camisole Top",
        "<p>Flowy camisole top in premium woven fabric. Relaxed fit, breathable, perfect for layering.</p>",
        "camisole, top, women, flowy",
        "Tops",
        "Saadaa",
        "Size",
        "XS,S,M,L,XL,2XL,3XL,4XL",
        "XS:0.18,S:0.19,M:0.20,L:0.21,XL:0.22,2XL:0.24,3XL:0.26,4XL:0.28",
        "1499.00",
        "1999.00",
        "Flowy woven camisole top. Breathable fabric, relaxed fit, sizes XS to 4XL.",
        # ---- metafields ----
        "Non-stretchable woven fabric. If your bust and hip are in different sizes, pick the larger size.",
        "",
        "Flowy Camisole Top",
        "women-jade-palazzo-pant, women-mint-night-pants",
        "Jade",
        "women-black-camisole-top, women-white-camisole-top",
        "rgb(167,188,169)",
        "women-flowy-camisole-top-spec",
    ],
    [
        "Fleece Hoodie",
        "<p>Warm fleece hoodie with kangaroo pocket and adjustable drawstring.</p>",
        "hoodie, winter, fleece",
        "Hoodies",
        "Saadaa",
        "Size",
        "S,M,L,XL,2XL,3XL",
        "S:0.55,M:0.60,L:0.65,XL:0.70,2XL:0.78,3XL:0.85",
        "2499.00",
        "",
        "Stay cosy in our premium fleece hoodie. Sizes S to 3XL.",
        # ---- metafields ----
        "Stretchable fleece. True to size. Machine wash cold.",
        "",
        "Fleece Hoodie",
        "",
        "Classic",
        "",
        "rgb(60,60,60)",
        "",
    ],
]

# ---------------------------------------------------------------------------
# Weave canonical policy text (pulled live from weavebyshubhkari.myshopify.com).
# Identical across products on the store, so it ships as the example default.
# ---------------------------------------------------------------------------
WEAVE_SHIPPING_INFO = (
    "At We'ave By Shubhkari, we are committed to delivering your products quickly, safely, and "
    "cost-effectively. On average, it takes us 2-3 business days to dispatch orders from our warehouse "
    "across India. If there are any delays, we will inform you immediately. Once your order is dispatched, "
    "you can typically expect delivery within 7-8 days. We work with trusted courier services to ensure "
    "timely delivery and will send you tracking information via email as soon as your shipment is on its way.\n\n"
    "Please note that cancellation requests are accepted only within 24 hours of placing your order."
)

WEAVE_RETURN_EXCHANGE = (
    "**Returns Policy**\n\n"
    "At We'ave by Shubhkari, we offer a 7-day return policy. If you are not satisfied with your product, "
    "please email us at weavebyshubhkari@gmail.com within 7 days of receiving your parcel. To be eligible for "
    "a return, items must be unused, unworn, unwashed, and undamaged, and should be returned in their original packaging.\n\n"
    "**Refunds (if applicable)**\n\n"
    "Once we receive and inspect your returned item, we will notify you via email regarding the approval or "
    "rejection of your refund. If approved, your refund will be processed, and a credit will be applied to your "
    "original method of payment within a specified number of days.\n\n"
    "**Late or Missing Refunds (if applicable)**\n\n"
    "If you have not yet received your refund, first check your bank account. Then contact your concerned mode of "
    "payment company, as it may take some time before your refund is officially posted. If needed, contact your "
    "bank, as there may be a processing delay. If you have completed these steps and still have not received your "
    "refund, please reach out to us at weavebyshubhkari@gmail.com.\n\n"
    "**Sale Items (if applicable)**\n\n"
    "Please note that only regular-priced items are eligible for a refund. Sale items cannot be refunded.\n\n"
    "**Exchanges (if applicable)**\n\n"
    "We offer exchanges for defective or damaged items. To request an exchange for the same item, please email us "
    "at weavebyshubhkari@gmail.com and send your item to:  G1/153 Garment Zone, Sitapura Industrial Area, Jaipur, "
    "Rajasthan 302022 \n\n"
    "**Shipping**\n\n"
    "To return your product, please mail it to: G1/153 Garment Zone, Sitapura Industrial Area, Jaipur, Rajasthan "
    "302022 \n\n"
    "The time it takes for your exchanged product to reach you may vary depending on your location."
)

# Weave sample rows — modelled on real listings (Size + single Fabric, manual SKU repeated
# per size, INR pricing, lowercase slash tags, vendor fixed to the brand).
SAMPLE_DATA_WEAVE = [
    [
        "Abstract Block Print Shirt",
        "<p>Hand-block printed shirt in breathable poplin. Relaxed everyday fit.</p>",
        "everyday-essential, shirt/tops",
        "Everyday Essentials",
        "We'ave By Shubhkari",
        "Size",
        "XS,S,M,L,XL,XXL,3XL",
        "Fabric",
        "Poplin",
        "XS:0.25,S:0.26,M:0.27,L:0.28,XL:0.30,XXL:0.32,3XL:0.34",
        "2999.00",
        "3500.00",
        "Hand-block printed poplin shirt. Relaxed fit, sizes XS to 3XL.",
        "WE-EE-064-WHITE",
        WEAVE_SHIPPING_INFO,
        WEAVE_RETURN_EXCHANGE,
    ],
    [
        "Poplin Baggy Pant",
        "<p>Relaxed baggy pant in soft poplin. Easy everyday wear.</p>",
        "bottom",
        "",
        "We'ave By Shubhkari",
        "Size",
        "XS,S,M,L,XL,XXL",
        "Fabric",
        "Poplin",
        "",
        "999.00",
        "",
        "Relaxed poplin baggy pant. Sizes XS to XXL.",
        "",
        WEAVE_SHIPPING_INFO,
        WEAVE_RETURN_EXCHANGE,
    ],
]

# ---------------------------------------------------------------------------
# Brand registry
# ---------------------------------------------------------------------------
BRANDS = {
    "saadaa": {"columns": COLUMNS_SAADAA, "out": "products_template_saadaa.xlsx", "sample": SAMPLE_DATA},
    "weave":  {"columns": COLUMNS_WEAVE,  "out": "products_template_weave.xlsx",  "sample": SAMPLE_DATA_WEAVE},
}

# ---------------------------------------------------------------------------
# SKU notes per brand (brand-aware line in Instructions sheet)
# ---------------------------------------------------------------------------
SKU_NOTES = {
    "saadaa": "• SKUs are auto-generated from your product tag (e.g. SDCP) + color + size. No sku column needed.",
    "weave":  "• Enter ONE sku per product in the sku column (e.g. WE-WB-007-WHITE); it is applied to every size variant.",
}


# ---------------------------------------------------------------------------
# Styling helpers
# ---------------------------------------------------------------------------

def make_border():
    thin = Side(style="thin", color="D0D0D0")
    return Border(left=thin, right=thin, top=thin, bottom=thin)


def _apply_header_row(ws, columns):
    """Write styled header row at row 1 and set column widths."""
    header_fill  = PatternFill("solid", fgColor="1A1A2E")
    header_font  = Font(name="Calibri", bold=True, color="FFFFFF", size=11)
    center_align = Alignment(horizontal="center", vertical="center", wrap_text=True)

    for col_idx, (col_name, col_width, _) in enumerate(columns, start=1):
        cell = ws.cell(row=1, column=col_idx, value=col_name)
        cell.font      = header_font
        cell.fill      = header_fill
        cell.alignment = center_align
        cell.border    = make_border()
        ws.column_dimensions[get_column_letter(col_idx)].width = col_width
    ws.row_dimensions[1].height = 28


def _apply_notes_row(ws, columns, row=2):
    """Write italic hint row describing each column."""
    note_fill = PatternFill("solid", fgColor="F0F4FF")
    note_font = Font(name="Calibri", italic=True, color="555577", size=9)
    for col_idx, (_, _, note) in enumerate(columns, start=1):
        cell = ws.cell(row=row, column=col_idx, value=note)
        cell.font      = note_font
        cell.fill      = note_fill
        cell.alignment = Alignment(horizontal="left", vertical="top", wrap_text=True)
        cell.border    = make_border()
    ws.row_dimensions[row].height = 50


def _apply_sample_rows(ws, samples, start_row=3):
    """Write sample data rows starting at given row."""
    row_fills = [
        PatternFill("solid", fgColor="FFFFFF"),
        PatternFill("solid", fgColor="F8F9FF"),
    ]
    data_font  = Font(name="Calibri", size=10)
    left_align = Alignment(horizontal="left", vertical="top", wrap_text=True)
    for row_offset, row_data in enumerate(samples, start=start_row):
        fill = row_fills[(row_offset - start_row) % 2]
        for col_idx, value in enumerate(row_data, start=1):
            cell = ws.cell(row=row_offset, column=col_idx, value=value)
            cell.font      = data_font
            cell.fill      = fill
            cell.alignment = left_align
            cell.border    = make_border()
        ws.row_dimensions[row_offset].height = 40


# ---------------------------------------------------------------------------
# Main template builder
# ---------------------------------------------------------------------------

def create_template(columns, output_file, sample_data=None, brand="saadaa"):
    wb = openpyxl.Workbook()

    # ----------------------------------------------------------------
    # Sheet 1 — Example (reference only; shows one filled row)
    # ----------------------------------------------------------------
    ws_ex = wb.active
    ws_ex.title = "Example"
    _apply_header_row(ws_ex, columns)
    _apply_notes_row(ws_ex, columns, row=2)
    if sample_data:
        _apply_sample_rows(ws_ex, sample_data[:1], start_row=3)

    # ----------------------------------------------------------------
    # Sheet 2 — Products (MAIN; user fills starting at row 2)
    # ----------------------------------------------------------------
    ws_prod = wb.create_sheet("Products")
    _apply_header_row(ws_prod, columns)

    # Make the "Products" sheet the active sheet when the file opens
    wb.active = wb.sheetnames.index("Products")

    # ----------------------------------------------------------------
    # Sheet 3 — Instructions
    # ----------------------------------------------------------------
    ws2 = wb.create_sheet("Instructions")
    ws2.column_dimensions["A"].width = 90

    sku_note = SKU_NOTES.get(brand, SKU_NOTES["saadaa"])

    instructions = [
        ("SHOPIFY PRODUCT LISTER — EXCEL TEMPLATE GUIDE", True, "1A1A2E", "FFFFFF", 14),
        ("", False, "FFFFFF", "000000", 11),
        ("WORKBOOK STRUCTURE", True, "2D6A4F", "FFFFFF", 12),
        ("Sheet 1  'Example'       Read-only reference. Shows ONE filled product row.", False, "F0FFF4", "000000", 10),
        ("Sheet 2  'Products'      THE MAIN SHEET. Add your products starting at row 2.", False, "F0FFF4", "000000", 10),
        ("                          The uploader reads this sheet only.", False, "F0FFF4", "000000", 10),
        ("Sheet 3  'Instructions'  This guide.", False, "F0FFF4", "000000", 10),
        ("", False, "FFFFFF", "000000", 11),
        ("COLUMN REFERENCE", True, "2D6A4F", "FFFFFF", 12),
        ("product_name     (required)  Product title shown in Shopify.", False, "F0FFF4", "000000", 10),
        ("description      HTML or plain text.", False, "F0FFF4", "000000", 10),
        ("tags             Comma-separated tags.", False, "F0FFF4", "000000", 10),
        ("product_type     Category label, e.g. T-Shirts.", False, "F0FFF4", "000000", 10),
        ("vendor           Brand name (optional).", False, "F0FFF4", "000000", 10),
        ("option_name      Label for the variant option, e.g. Size or Color.", False, "F0FFF4", "000000", 10),
        ("option_values    Comma-separated option values. e.g. XS,S,M,L,XL,2XL,3XL,4XL", False, "F0FFF4", "000000", 10),
        ("variant_weights   Weight (grams) per variant. e.g. S:140,M:160,L:180,XL:200 (decimals like 0.14 also accepted — auto-converts from kg).", False, "F0FFF4", "000000", 10),
        ("base_price        Selling price. Single: 29.99  OR  per-variant: XS:19.99,XL:22.99", False, "F0FFF4", "000000", 10),
        ("compare_at_price  Optional 'Compare at' / MSRP. Same format as base_price. Leave blank to skip.", False, "F0FFF4", "000000", 10),
        ("meta_description  SEO description (~160 chars).", False, "F0FFF4", "000000", 10),
        ("", False, "FFFFFF", "000000", 11),
        ("METAFIELD COLUMNS (pre-configured for this store)", True, "2D6A4F", "FFFFFF", 12),
        ("Column naming pattern:  metafield_<namespace>.<key>", False, "F0FFF4", "000000", 10),
        ("Types are fetched from Shopify metafield definitions at upload time.", False, "F0FFF4", "000000", 10),
        ("", False, "FFFFFF", "000000", 11),
        ("metafield_custom.size_chart_note         rich text. Plain text / HTML → auto-wrapped into rich-text JSON.", False, "FFF8DC", "000000", 10),
        ("metafield_custom.data_sizing_id_kiwi     multi-line text. External sizing ID. Leave blank if unused.", False, "FFF8DC", "000000", 10),
        ("metafield_custom.category_filter_name    single-line text. e.g.  Flowy Camisole Top", False, "FFF8DC", "000000", 10),
        ("metafield_custom.style_with_product      list of product handles, comma-separated.", False, "FFF8DC", "000000", 10),
        ("                                         e.g.  women-jade-palazzo-pant, women-mint-night-pants", False, "FFF8DC", "000000", 10),
        ("metafield_custom.product_variant_name    single-line text. e.g.  Jade", False, "FFF8DC", "000000", 10),
        ("metafield_custom.product_variants        list of product handles, comma-separated.", False, "FFF8DC", "000000", 10),
        ("metafield_custom.product_variant_value   single-line text. e.g.  rgb(167,188,169)", False, "FFF8DC", "000000", 10),
        ("metafield_custom.product_specification   metaobject handle (single).", False, "FFF8DC", "000000", 10),
        ("", False, "FFFFFF", "000000", 11),
        ("PRODUCT HANDLES", True, "2D6A4F", "FFFFFF", 12),
        ("A handle is the URL slug of a product, e.g. women-jade-palazzo-pant.", False, "F0FFF4", "000000", 10),
        ("You can find it in Shopify admin under the product's SEO section (end of the URL).", False, "F0FFF4", "000000", 10),
        ("Unknown handles will be flagged during validation BEFORE any upload.", False, "F0FFF4", "000000", 10),
        ("", False, "FFFFFF", "000000", 11),
        ("NOTES", True, "C62828", "FFFFFF", 12),
        ("• Only the 'Products' sheet is read by the uploader. 'Example' is reference-only.", False, "FFF3F3", "000000", 10),
        ("• Do not rename the 'Products' sheet or its columns.", False, "FFF3F3", "000000", 10),
        (sku_note, False, "FFF3F3", "000000", 10),
        ("• Add your products starting at row 2 of the 'Products' sheet.", False, "FFF3F3", "000000", 10),
        ("• Validate in the UI before uploading — it catches bad handles early.", False, "FFF3F3", "000000", 10),
    ]

    for r_idx, (text, bold, bg, fg, size) in enumerate(instructions, start=1):
        cell = ws2.cell(row=r_idx, column=1, value=text)
        cell.font      = Font(name="Calibri", bold=bold, color=fg, size=size)
        cell.fill      = PatternFill("solid", fgColor=bg)
        cell.alignment = Alignment(horizontal="left", vertical="center")
        ws2.row_dimensions[r_idx].height = 20

    wb.save(output_file)
    print(f"Template created: {output_file}")
    print(f"Open in Excel. Fill the 'Products' sheet from row 2 onwards.")
    print(f"Then upload via the web UI:  cd web && npm run dev  (http://localhost:3000)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate Shopify product upload template")
    parser.add_argument(
        "--brand",
        choices=list(BRANDS.keys()),
        default="saadaa",
        help="Which brand template to generate (default: saadaa)",
    )
    args = parser.parse_args()

    brand = args.brand
    cfg = BRANDS[brand]
    create_template(cfg["columns"], cfg["out"], cfg["sample"], brand)
