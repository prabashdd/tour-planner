"""
Builds docs/Serene-Travels-Full-Cost-Breakdown.xlsx: the hosting cost sheet (Vercel, Neon, Blob, Resend, domain) with the running costs added that the
hosting sheet did not have: ChatGPT (OpenAI) itineraries, and the Google Maps Platform APIs the app calls (Routes for live distances, Places for hotel photos).

It opens docs/Serene-Travels-Cost-Sheet.xlsx, keeps every sheet and formula in it, changes the domain line to the owner's local price (LKR 5,000 a year), and
adds four sheets: Full cost summary, Added inputs, OpenAI, Google APIs. Run from the repository root:  python tools/build_full_cost_sheet.py
then recalculate:  python <xlsx skill>/scripts/recalc.py docs/Serene-Travels-Full-Cost-Breakdown.xlsx
"""
import openpyxl
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.worksheet.properties import PageSetupProperties

SRC = "docs/Serene-Travels-Cost-Sheet.xlsx"
OUT = "docs/Serene-Travels-Full-Cost-Breakdown.xlsx"

BRAND = "FFC41E3A"
F_HEAD = PatternFill("solid", fgColor=BRAND)
F_GROUP = PatternFill("solid", fgColor="FFFCEBEE")
F_SUB = PatternFill("solid", fgColor="FFF9D4DA")
F_KEY = PatternFill("solid", fgColor="FFFFFF00")
BLACK, BLUE, WHITE = "FF000000", "FF0000FF", "FFFFFFFF"
USD = '\\$#,##0.00;"($"#,##0.00\\);\\-'
USD4 = '\\$#,##0.0000;"($"#,##0.0000\\);\\-'
USD5 = '\\$#,##0.00000;"($"#,##0.00000\\);\\-'
LKR = '#,##0;\\(#,##0\\);\\-'
NUM = '#,##0;\\(#,##0\\);\\-'
NUM1 = '#,##0.0;\\(#,##0.0\\);\\-'
PCT = '0%'
thin = Side(style="thin", color="FFD9D9D9")


def font(bold=False, color=BLACK, size=10):
    return Font(name="Arial", size=size, bold=bold, color=color)


def title(ws, text, sub):
    ws["A1"] = text
    ws["A1"].font = font(True, size=16)
    ws["A2"] = sub
    ws["A2"].font = font()
    ws["A2"].alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("A2:F2")
    ws.row_dimensions[2].height = 42


def header(ws, row, labels):
    for i, label in enumerate(labels, start=1):
        c = ws.cell(row=row, column=i, value=label)
        c.font = font(True, WHITE)
        c.fill = F_HEAD
        c.alignment = Alignment(horizontal="left" if i <= 2 else "center", vertical="center", wrap_text=True)


def group(ws, row, text, cols=6):
    for i in range(1, cols + 1):
        ws.cell(row=row, column=i).fill = F_GROUP
    ws.cell(row=row, column=1, value=text).font = font(True)


def line(ws, row, label, how, values, fmt, *, inputs=False, bold=False, fill=None, note=None, note_col=6):
    """values: three cells for Low / Expected / High (columns C, D, E on calculation sheets; B, C, D on the inputs sheet)."""
    first = 2 if inputs else 3
    ws.cell(row=row, column=1, value=label).font = font(bold)
    if not inputs:
        ws.cell(row=row, column=2, value=how).font = font(False)
        ws.cell(row=row, column=2).alignment = Alignment(wrap_text=True, vertical="top")
    for k, v in enumerate(values):
        c = ws.cell(row=row, column=first + k, value=v)
        is_input = inputs and not (isinstance(v, str) and v.startswith("="))
        c.font = font(bold, BLUE if is_input else BLACK)
        c.number_format = fmt
        c.alignment = Alignment(horizontal="right", vertical="top")
    if fill:
        for i in range(1, 7 if inputs else 6):
            ws.cell(row=row, column=i).fill = fill
    if note:
        n = ws.cell(row=row, column=note_col, value=note)
        n.font = font()
        n.alignment = Alignment(wrap_text=True, vertical="top")
    ws.cell(row=row, column=1).alignment = Alignment(wrap_text=True, vertical="top")


wb = openpyxl.load_workbook(SRC)
cost = wb["Cost sheet"]
assum = wb["Assumptions"]

# ---------------------------------------------------------------------------------------------------------------------
# Added inputs
# ---------------------------------------------------------------------------------------------------------------------
inp = wb.create_sheet("Added inputs")
title(
    inp,
    "Serene Travels - inputs for ChatGPT, Google and the domain",
    "Blue = typed-in input. Black = formula. Change the Expected column (C); Low and High are separate guesses you can overtype. The hosting inputs are on 'Assumptions' and "
    "'Vendor prices (USD)'. Usage figures here are estimates of how the app is used, not measurements: replace them with real counts once the system is live.",
)
header(inp, 4, ["Input", "Low", "Expected", "High", "Unit", "Where it comes from"])
R = {}


def add(key, label, vals, unit, note, fmt=NUM):
    row = inp.max_row + 1
    R[key] = row
    line(inp, row, label, None, vals, fmt, inputs=True, note=note)
    inp.cell(row=row, column=5, value=unit).font = font()
    inp.cell(row=row, column=5).alignment = Alignment(wrap_text=True, vertical="top")
    return row


def grp(text):
    group(inp, inp.max_row + 1, text)


grp("1. ChatGPT (OpenAI): the written itinerary of a confirmed booking")
add("ai_share", "Share of confirmed bookings that get a ChatGPT-written itinerary", [1, 1, 1], "%", "ADR 0017: one written itinerary per confirmed booking, made by a Manager or Head Office. Lower it if not every booking gets one.", PCT)
add("ai_per", "Times it is written per booking (first draft plus any rewrite)", [1, 1.3, 2], "times", "A Manager can write it again. 1 = once. Expected assumes three bookings in ten are rewritten once.", NUM1)
add("ai_rate", "OpenAI cost to write one itinerary", [0.00085, 0.00085, 0.00085], "USD", "The owner's price list, model 'GPT-6 Luna': $0.85 per 1,000 itineraries ($0.09 for 100). See sheet 'OpenAI'.", USD5)

grp("2. Google Routes API: the 'Find live' distance button")
add("rt_per", "Live distance lookups per quotation", [0.5, 1, 2], "lookups", "The distance between two destinations normally comes from master data; the button asks Google only when an Agent presses it.", NUM1)

grp("3. Google Places API: hotel photos")
add("ph_new", "New places looked up on Google per month (a hotel or attraction the first time anyone opens its photos)", [20, 40, 100], "places", "Google's id for a place is found once by name and then kept (ADR 0019); listing a known place's photos is a free request. Only a place not seen before costs a search.", NUM)
add("ph_open", "Photo gallery opens per quotation", [1, 2, 4], "opens", "The Agent presses Photos; Google is asked only then (ADR 0019).", NUM1)
add("ph_view", "Picture requests per gallery open", [2, 3, 6], "pictures", "The gallery loads the picture on screen and the next one ahead; a further one for each the Agent steps to. There is no strip of small pictures any more.", NUM1)
add("cl_open", "Times the client opens the link, per booking", [3, 5, 10], "opens", "Each open of the client link page looks the hotels up again, unless the answer is still remembered (30 minutes) on that server.", NUM1)
add("cl_hotels", "Hotels per booking", [2, 3, 4], "hotels", "Three hotels on a typical round tour.", NUM1)
add("cl_google", "Share of hotels with no photos of their own (so Google's are used)", [0.25, 0.6, 1], "%", "Head Office's own photos (uploaded on the hotel page) cost nothing on the client link. Low = most hotels have their own photos; High = none do.", PCT)
add("cl_photos", "Pictures shown per hotel on the client link", [3, 3, 3], "pictures", "The page shows up to three (ADR 0018).", NUM1)
add("cl_fresh", "Share of client-link opens that need new Google requests", [0.5, 0.8, 1], "%", "Pictures the browser already holds (10-minute cache) cost nothing. 100% = no help from it.", PCT)

grp("4. Domain and certificate")
add("domain_lkr", "Domain and certificate, per year (local price)", [5000, 5000, 5000], "LKR / year", "The owner's local price. It replaces the $12 a year in the hosting sheet; it is converted at the exchange rate on 'Assumptions'.", LKR)

grp("5. Google Maps Platform prices (US dollars, global list)")
add("p_rt_free", "Compute Routes Essentials: free requests each month", [10000, 10000, 10000], "requests", "developers.google.com/maps/billing-and-pricing/pricing (read 2026-11-22; the page shows no date). The free amount is per SKU per billing account.")
add("p_rt_price", "Compute Routes Essentials: price per 1,000 after the free amount", [5, 5, 5], "USD / 1,000", "The button asks for distance and time only, with TRAFFIC_UNAWARE, which is the Essentials SKU. The price falls to $4 per 1,000 above 100,000 requests a month; this sheet ignores that.", USD)
add("p_ts_free", "Text Search Pro: free requests each month", [5000, 5000, 5000], "requests", "Asking for the place's name and photos is billed at the Pro SKU (Google bills at the highest SKU of the fields asked for).")
add("p_ts_price", "Text Search Pro: price per 1,000 after the free amount", [32, 32, 32], "USD / 1,000", "$25.60 per 1,000 above 100,000 a month; ignored here.", USD)
add("p_ph_free", "Place Photos: free requests each month", [1000, 1000, 1000], "requests", "Billed under 'Places API Place Details Photos'. VERIFY on the Cloud Console billing page: Google's page does not name the /media request.")
add("p_ph_price", "Place Photos: price per 1,000 after the free amount", [7, 7, 7], "USD / 1,000", "$5.60 per 1,000 above 100,000 a month; ignored here.", USD)

for col, w in zip("ABCDEF", [58, 14, 14, 14, 14, 78]):
    inp.column_dimensions[col].width = w
inp.freeze_panes = "B5"
for r in range(5, inp.max_row + 1):
    inp.row_dimensions[r].height = None


def I(key, col):
    """Reference to an input for the scenario in calculation column C/D/E (inputs sit in B/C/D)."""
    return f"'Added inputs'!{chr(ord(col) - 1)}${R[key]}"


def A(row, col):
    """Reference to a hosting assumption for calculation column C/D/E (assumptions sit in B/C/D)."""
    return f"Assumptions!{chr(ord(col) - 1)}${row}"


COLS = "CDE"

# the domain line of the hosting sheet now follows the owner's local price
assum["A45"] = "Domain name and certificate per year (owner's local price, LKR 5,000)"
for ac, ic in zip("BCD", "BCD"):
    assum[f"{ac}45"] = f"='Added inputs'!{ic}{R['domain_lkr']}/{ac}46"
    assum[f"{ac}45"].font = font(False, BLACK)
    assum[f"{ac}45"].number_format = USD
assum["D45"] = "=$C45"
cost["A3"] = "Hosting only. The full running cost, with ChatGPT and the Google APIs added, is on 'Full cost summary'."
cost["A3"].font = font(False)
cost["B39"] = "Yearly price (LKR 5,000 at the exchange rate) / 12"

# ---------------------------------------------------------------------------------------------------------------------
# OpenAI
# ---------------------------------------------------------------------------------------------------------------------
ai = wb.create_sheet("OpenAI")
title(
    ai,
    "Serene Travels - ChatGPT (OpenAI) cost",
    "The cost of the written itinerary (ADR 0017). The price per itinerary is the owner's price list for 'GPT-6 Luna'. The small drafting button on the City tours screen (a few "
    "calls when Head Office adds a tour) is left out: it is a few cents a year.",
)
header(ai, 4, ["Item", "How it is worked out", "Low", "Expected", "High"])
group(ai, 5, "Our volume", 5)
line(ai, 6, "Confirmed bookings per month", "Assumptions", [f"={A(19, c)}" for c in COLS], NUM)
line(ai, 7, "Itineraries billed per month", "Bookings x share written x times written", [f"={c}6*{I('ai_share', c)}*{I('ai_per', c)}" for c in COLS], NUM1)
line(ai, 8, "Cost per itinerary (USD)", "Owner's price list", [f"={I('ai_rate', c)}" for c in COLS], USD5)
line(ai, 9, "ChatGPT cost per month (USD)", "Itineraries x cost each", [f"={c}7*{c}8" for c in COLS], USD, bold=True, fill=F_SUB)
line(ai, 10, "ChatGPT cost per year (USD)", "Monthly x 12", [f"={c}9*12" for c in COLS], USD, bold=True, fill=F_KEY)
line(ai, 11, "ChatGPT cost per year (LKR)", "At the exchange rate on 'Assumptions'", [f"={c}10*{A(46, c)}" for c in COLS], LKR)

group(ai, 13, "The owner's price list: GPT-6 Luna", 5)
header(ai, 14, ["Number of itineraries", "Owner's price (USD)", "Worked out from the rate (USD)", "Difference (rounding)", "In LKR (worked out)"])
table = [(100, 0.09), (500, 0.43), (1000, 0.85), (5000, 4.25), (10000, 8.50), (50000, 42.50), (100000, 85.00)]
for k, (n, price) in enumerate(table):
    r = 15 + k
    ai.cell(row=r, column=1, value=n).font = font(False, BLUE)
    ai.cell(row=r, column=1).number_format = NUM
    ai.cell(row=r, column=1).alignment = Alignment(horizontal="left")
    ai.cell(row=r, column=2, value=price).font = font(False, BLUE)
    ai.cell(row=r, column=2).number_format = USD
    ai.cell(row=r, column=3, value=f"=A{r}*$D$8").font = font()
    ai.cell(row=r, column=3).number_format = USD
    ai.cell(row=r, column=4, value=f"=B{r}-C{r}").font = font()
    ai.cell(row=r, column=4).number_format = '\\$#,##0.000;"($"#,##0.000\\);\\-'
    ai.cell(row=r, column=5, value=f"=C{r}*Assumptions!$C$46").font = font()
    ai.cell(row=r, column=5).number_format = LKR
ai.cell(row=23, column=1, value="Source: the owner's price list for 'GPT-6 Luna' (screenshot, 2026-11-22), taken as given and not checked against OpenAI's own price page. The rate is the Expected cost per itinerary on 'Added inputs'. The list is rounded to the cent, so the difference column is below half a cent.").font = font()
ai.merge_cells("A23:E23")
ai.cell(row=23, column=1).alignment = Alignment(wrap_text=True, vertical="top")
ai.row_dimensions[23].height = 44
ai.cell(row=24, column=1, value="Before use: the app's model setting (Settings > AI drafting) starts as gpt-4.1-mini. Change it to the exact model name OpenAI gives for 'GPT-6 Luna', or this price does not apply.").font = font(True)
ai.merge_cells("A24:E24")
ai.cell(row=24, column=1).alignment = Alignment(wrap_text=True, vertical="top")
ai.row_dimensions[24].height = 32
for col, w in zip("ABCDE", [36, 38, 18, 18, 18]):
    ai.column_dimensions[col].width = w
ai.freeze_panes = "A5"

# ---------------------------------------------------------------------------------------------------------------------
# Google APIs
# ---------------------------------------------------------------------------------------------------------------------
g = wb.create_sheet("Google APIs")
title(
    g,
    "Serene Travels - Google Maps Platform cost",
    "Routes API (live distances) and Places API (hotel photos) as the app calls them. Google gives a free amount each month for each kind of request and charges only above it. "
    "Requests of UAT and PROD count together when they share a Google Cloud billing account. Sheets and Gemini are not used, so there is nothing to add for them.",
)
header(g, 4, ["Item", "How it is worked out", "Low", "Expected", "High"])
group(g, 5, "Routes API: the 'Find live' distance button (Compute Routes Essentials)", 5)
line(g, 6, "Lookups per month", "Quotations x lookups each", [f"={A(18, c)}*{I('rt_per', c)}" for c in COLS], NUM)
line(g, 7, "Free each month", "Google", [f"={I('p_rt_free', c)}" for c in COLS], NUM)
line(g, 8, "Charged requests", "Lookups above the free amount", [f"=MAX(0,{c}6-{c}7)" for c in COLS], NUM)
line(g, 9, "Price per 1,000 (USD)", "Google", [f"={I('p_rt_price', c)}" for c in COLS], USD)
line(g, 10, "Subtotal: Routes (USD per month)", "Charged / 1,000 x price", [f"={c}8/1000*{c}9" for c in COLS], USD, bold=True, fill=F_SUB)

group(g, 11, "Places API: finding a place the first time (Text Search Pro)", 5)
line(g, 12, "Searches to find a new place (once per place)", "New places a month", [f"={I('ph_new', c)}" for c in COLS], NUM)
line(g, 13, "Searches for a place already known", "Its id is kept, and listing its photos is a free request", [0, 0, 0], NUM)
line(g, 14, "Searches per month", "Sum", [f"={c}12+{c}13" for c in COLS], NUM)
line(g, 15, "Free each month", "Google", [f"={I('p_ts_free', c)}" for c in COLS], NUM)
line(g, 16, "Charged requests", "Searches above the free amount", [f"=MAX(0,{c}14-{c}15)" for c in COLS], NUM)
line(g, 17, "Price per 1,000 (USD)", "Google", [f"={I('p_ts_price', c)}" for c in COLS], USD)
line(g, 18, "Subtotal: Text Search (USD per month)", "Charged / 1,000 x price", [f"={c}16/1000*{c}17" for c in COLS], USD, bold=True, fill=F_SUB)

group(g, 19, "Places API: the pictures (Place Photos)", 5)
line(g, 20, "Pictures for the Agent's gallery", "Quotations x gallery opens x pictures looked at", [f"={A(18, c)}*{I('ph_open', c)}*{I('ph_view', c)}" for c in COLS], NUM)
line(g, 21, "Pictures for the client link", "Bookings x opens x hotels x share on Google x pictures each x share needing new requests", [f"={A(19, c)}*{I('cl_open', c)}*{I('cl_hotels', c)}*{I('cl_google', c)}*{I('cl_photos', c)}*{I('cl_fresh', c)}" for c in COLS], NUM)
line(g, 22, "Picture requests per month", "Sum", [f"={c}20+{c}21" for c in COLS], NUM)
line(g, 23, "Free each month", "Google", [f"={I('p_ph_free', c)}" for c in COLS], NUM)
line(g, 24, "Charged requests", "Requests above the free amount", [f"=MAX(0,{c}22-{c}23)" for c in COLS], NUM)
line(g, 25, "Price per 1,000 (USD)", "Google", [f"={I('p_ph_price', c)}" for c in COLS], USD)
line(g, 26, "Subtotal: Place Photos (USD per month)", "Charged / 1,000 x price", [f"={c}24/1000*{c}25" for c in COLS], USD, bold=True, fill=F_SUB)

group(g, 27, "Total", 5)
line(g, 28, "TOTAL GOOGLE (USD per month)", "Routes + Text Search + Place Photos", [f"={c}10+{c}18+{c}26" for c in COLS], USD, bold=True, fill=F_KEY)
line(g, 29, "TOTAL GOOGLE (USD per year)", "Monthly x 12", [f"={c}28*12" for c in COLS], USD, bold=True, fill=F_KEY)

group(g, 30, "What Head Office can do to bring the Google cost down", 5)
line(g, 31, "Google cost if every hotel had photos of its own (USD per month)", "The client link uses none; the Agents' Photos buttons and the Routes button still do", [f"={c}10+MAX(0,{c}12-{c}15)/1000*{c}17+MAX(0,{c}20-{c}23)/1000*{c}25" for c in COLS], USD)
line(g, 32, "Saving per month from uploading Head Office's own photos (USD)", "Total Google - the line above", [f"={c}28-{c}31" for c in COLS], USD, bold=True)
line(g, 33, "Google cost with the Agents' Photos buttons switched off (USD per month)", "Settings > Google services switch; the client link and the Routes button still use Google", [f"={c}10+MAX(0,{c}13-{c}15)/1000*{c}17+MAX(0,{c}21-{c}23)/1000*{c}25" for c in COLS], USD)
line(g, 34, "Saving per month from switching the Agents' buttons off (USD)", "Total Google - the line above", [f"={c}28-{c}33" for c in COLS], USD, bold=True)
line(g, 35, "Google cost with both of the above (Routes button only, USD per month)", "Own photos for every hotel and the Agents' buttons off", [f"={c}10" for c in COLS], USD)

group(g, 36, "Check", 5)
line(g, 37, "Any kind of request above 100,000 a month?", "The price falls above that; this sheet uses the first-tier price, so it overstates slightly", [f'=IF(MAX({c}6,{c}14,{c}22)>100000,"ABOVE 100,000","OK")' for c in COLS], "@")
for col, w in zip("ABCDE", [56, 52, 18, 18, 18]):
    g.column_dimensions[col].width = w
g.freeze_panes = "A5"

# ---------------------------------------------------------------------------------------------------------------------
# Full cost summary
# ---------------------------------------------------------------------------------------------------------------------
s = wb.create_sheet("Full cost summary", 0)
title(
    s,
    "Serene Travels - full running cost",
    "US dollars per month for UAT + PROD, for 1,000 registered agents: hosting (Vercel, Neon, Blob), email (Resend), the domain at the local price, ChatGPT itineraries and the "
    "Google Routes and Places APIs. Low / Expected / High follow the inputs on 'Assumptions', 'Vendor prices (USD)' and 'Added inputs'.",
)
header(s, 4, ["Item", "Where it comes from", "Low", "Expected", "High"])
group(s, 5, "Running cost per month (USD)", 5)
items = [
    ("Vercel Pro (hosting, UAT and PROD)", "Cost sheet, subtotal A", "'Cost sheet'!{c}21"),
    ("Neon Postgres (databases)", "Cost sheet, subtotal B", "'Cost sheet'!{c}28"),
    ("Vercel Blob (PDFs, dumps)", "Cost sheet, subtotal C", "'Cost sheet'!{c}33"),
    ("Resend (email)", "Cost sheet, subtotal D", "'Cost sheet'!{c}37"),
    ("Domain and certificate (LKR 5,000 a year)", "Yearly price at the exchange rate / 12", "'Cost sheet'!{c}39"),
    ("Other tools (error tracking, logs)", "Assumptions", "'Cost sheet'!{c}40"),
    ("ChatGPT (OpenAI): written itineraries", "Sheet 'OpenAI'", "OpenAI!{c}9"),
    ("Google Routes API: live distances", "Sheet 'Google APIs'", "'Google APIs'!{c}10"),
    ("Google Places API: finding a place the first time (Text Search)", "Sheet 'Google APIs'", "'Google APIs'!{c}18"),
    ("Google Places API: hotel pictures (Place Photos)", "Sheet 'Google APIs'", "'Google APIs'!{c}26"),
]
first = 6
for k, (label, how, ref) in enumerate(items):
    line(s, first + k, label, how, ["=" + ref.format(c=c) for c in COLS], USD)
last = first + len(items) - 1  # 15
line(s, 16, "Total before contingency", "Sum of the lines above", [f"=SUM({c}{first}:{c}{last})" for c in COLS], USD, bold=True, fill=F_SUB)
line(s, 17, "Contingency", "Rate on 'Assumptions' x the total", [f"={c}16*{A(47, c)}" for c in COLS], USD)
line(s, 18, "TOTAL PER MONTH (USD)", "Total + contingency", [f"={c}16+{c}17" for c in COLS], USD, bold=True, fill=F_KEY)
line(s, 19, "Total per month (LKR)", "At the exchange rate on 'Assumptions'", [f"={c}18*{A(46, c)}" for c in COLS], LKR, fill=F_KEY)
line(s, 20, "TOTAL PER YEAR (USD)", "Monthly x 12", [f"={c}18*12" for c in COLS], USD, bold=True, fill=F_KEY)
line(s, 21, "Total per year (LKR)", "Monthly x 12", [f"={c}19*12" for c in COLS], LKR, fill=F_KEY)

group(s, 22, "What it means", 5)
line(s, 23, "Cost per quotation (USD)", "Total / quotations a month", [f"=IF({A(18, c)}=0,0,{c}18/{A(18, c)})" for c in COLS], USD)
line(s, 24, "Cost per confirmed booking (USD)", "Total / bookings a month", [f"=IF({A(19, c)}=0,0,{c}18/{A(19, c)})" for c in COLS], USD)
line(s, 25, "Cost per registered agent (USD)", "Total / registered agents", [f"=IF({A(6, c)}=0,0,{c}18/{A(6, c)})" for c in COLS], USD)

group(s, 26, "Share of the bill (before contingency)", 5)
shares = [("Vercel", [6]), ("Neon and Blob", [7, 8]), ("Resend", [9]), ("Domain and other tools", [10, 11]), ("ChatGPT", [12]), ("Google (Routes and Places)", [13, 14, 15])]
for k, (label, rows) in enumerate(shares):
    line(s, 27 + k, label, "Share of 'Total before contingency'", [f"=IF({c}16=0,0,({'+'.join(f'{c}{r}' for r in rows)})/{c}16)" for c in COLS], PCT)

group(s, 34, "Reading the result", 5)
notes = [
    "ChatGPT is the smallest line: at the owner's price it costs about a dollar a month, or less, for the whole business.",
    "Google's Place Photos line is the one to watch ($7 per 1,000 pictures after the first 1,000 a month). Since ADR 0019 the app asks Google only when an Agent presses Photos, finds each place once and keeps its id, and loads no strip of small pictures; before that, finding places cost $32 per 1,000 and made up most of the bill.",
    "Whatever is chosen, set a budget alert and a daily quota cap on the Places API in the Google Cloud console, so a busy day or a loop cannot run up the bill.",
    "Usage figures for Google and ChatGPT are estimates (sheet 'Added inputs'). Replace them with real counts from the Google Cloud console and the OpenAI usage page after the first month.",
    "Vendor prices are as found on the vendors' public pages on 2026-11-21 and 2026-11-22. Where a page was unclear it is marked VERIFY in the notes.",
]
for k, text in enumerate(notes):
    c = s.cell(row=35 + k, column=1, value=text)
    c.font = font()
    c.alignment = Alignment(wrap_text=True, vertical="top")
    s.merge_cells(start_row=35 + k, start_column=1, end_row=35 + k, end_column=5)
    s.row_dimensions[35 + k].height = 44
for col, w in zip("ABCDE", [52, 46, 18, 18, 18]):
    s.column_dimensions[col].width = w
s.freeze_panes = "A5"

chart = BarChart()
chart.type = "bar"
chart.title = "Monthly cost by item, Expected (USD)"
chart.style = 10
chart.roundedCorners = False
chart.legend = None
chart.x_axis.delete = False
chart.y_axis.delete = False
chart.y_axis.numFmt = "$#,##0"
chart.y_axis.majorGridlines = None
chart.add_data(Reference(s, min_col=4, min_row=5, max_row=last), titles_from_data=False)
chart.set_categories(Reference(s, min_col=1, min_row=6, max_row=last))
chart.height = 9
chart.width = 18
s.add_chart(chart, "G4")

# ---------------------------------------------------------------------------------------------------------------------
# Notes and sources: what this version adds
# ---------------------------------------------------------------------------------------------------------------------
notes_ws = wb["Notes and sources"]
r0 = notes_ws.max_row + 2
extra = [
    ("Added on 2026-11-22: ChatGPT, Google and the local domain price", True),
    ("ChatGPT: the owner's price list for 'GPT-6 Luna' ($0.09 per 100 itineraries, $0.85 per 1,000, $85.00 per 100,000), taken as given. One itinerary is written per confirmed booking (ADR 0017).", False),
    ("Domain and certificate: LKR 5,000 a year, the owner's local price, converted at the exchange rate on 'Assumptions'.", False),
    ("Google Maps Platform prices: developers.google.com/maps/billing-and-pricing/pricing (global list, no date shown on the page, read 2026-11-22). Compute Routes Essentials: 10,000 free a month, $5.00 per 1,000. Text Search Pro: 5,000 free, $32.00 per 1,000. Place Photos (Place Details Photos SKU): 1,000 free, $7.00 per 1,000. Above 100,000 requests a month each price falls; the sheet ignores that.", False),
    ("ADR 0019 (2026-11-22): a place is found by name once (Text Search Pro, because the name is asked for, to check it is the right place), and its Google place id is stored, which Google's policies page allows without limit. A known place's photos are listed with Place Details asking for the id and photos fields only, which Google bills under 'Place Details Essentials (IDs Only)', listed as free and unlimited. Only the pictures (Place Photos) are charged.", False),
    ("Which SKU applies: Google's SKU detail pages say a request is billed at the highest SKU of the fields asked for (so the hotel lookup, which asks for the name and photos, is Text Search Pro), and that Compute Routes is Essentials unless it uses a Pro or Enterprise feature (traffic-aware routing, more than 10 waypoints and so on). The app asks for TRAFFIC_UNAWARE and distance and time only. VERIFY the Place Photos SKU on the Cloud Console billing report: Google's pages do not name the photo media request.", False),
    ("Google's free amounts are per SKU per billing account each month. If UAT and PROD share one billing account, their requests are added together; if they use separate accounts, each has its own free amount.", False),
]
for k, (text, bold) in enumerate(extra):
    c = notes_ws.cell(row=r0 + k, column=1, value=text)
    c.font = font(bold)
    c.alignment = Alignment(wrap_text=True, vertical="top")
    if bold:
        c.fill = F_GROUP

# page setup for printing
for ws in (s, inp, ai, g):
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.sheet_view.showGridLines = False

order = ["Full cost summary", "Added inputs", "OpenAI", "Google APIs", "Cost sheet", "Assumptions", "Vendor prices (USD)", "AWS comparison", "Neon options", "Notes and sources"]
wb._sheets = [wb[n] for n in order]
wb.active = 0
wb.calculation.fullCalcOnLoad = True
wb.save(OUT)
print("saved", OUT, wb.sheetnames)
