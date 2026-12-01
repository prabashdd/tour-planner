"""Build the easy-to-fill hotel rate sheet (ADR 0078): apps/web/public/Rate-Sheet-v2.xlsx and docs/Rate-Sheet-v2.xlsx.

Upload the file to Google Drive and open it with Google Sheets, then share the sheet (Viewer) with the service account.
The sync (masterdata/sheet/wide.ts) reads these tabs by name and the data tabs by their header text, so tab names and header
texts must be kept as they are; the grey "auto" columns, the Start here tab and the Coverage tab are ignored by the sync.

Run:  python tools/build_rate_sheet_v2.py            the blank template (one grey example row per tab)
      python tools/build_rate_sheet_v2.py --demo OUT  a filled copy with invented hotels, for testing the layout and the sync
      python tools/build_rate_sheet_v2.py --out FILE  the blank template at FILE only (the shipped copies are not touched)
"""
import shutil
import sys
from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
OUTPUTS = [ROOT / "apps" / "web" / "public" / "Rate-Sheet-v2.xlsx", ROOT / "docs" / "Rate-Sheet-v2.xlsx"]

FONT = "Arial"
BRAND = "C41E3A"
INK = "1F2937"
MUTED = "6B7280"
EXAMPLE_FILL = PatternFill("solid", fgColor="F4F1EE")
AUTO_FILL = PatternFill("solid", fgColor="F3F4F6")
head_font = Font(name=FONT, bold=True, color="FFFFFF", size=10)
body_font = Font(name=FONT, size=10, color=INK)
example_font = Font(name=FONT, size=10, italic=True, color="666666")
auto_font = Font(name=FONT, size=10, italic=True, color=MUTED)
thin = Side(style="thin", color="D1D5DB")

# header fills: red = the basics, blue = extras and children, teal = rules, grey = automatic (do not type)
RED, BLUE, TEAL, GREY = "C41E3A", "3B5B7A", "1F6F6B", "6B7280"

# meal plan -> (header colour, tint, long name)
PLANS = [
    ("RO", "475569", "E2E8F0", "room only"),
    ("BB", "B45309", "FEF3C7", "bed and breakfast"),
    ("HB", "15803D", "DCFCE7", "half board (breakfast and dinner)"),
    ("FB", "6D28D9", "EDE9FE", "full board (all three meals)"),
    ("AI", "0E7490", "CFFAFE", "all inclusive"),
    ("UAI", "4D7C0F", "ECFCCB", "ultra all inclusive"),
]
OCC = [("Single", "one adult in the room"), ("Double", "two adults sharing"), ("Triple", "three adults sharing")]
UNIT = ("92400E", "F5E6D3")

HOTEL_ROWS, PERIOD_ROWS, ROOM_ROWS, RATE_ROWS = 300, 500, 500, 1000
FIRST = 3  # the first data row: row 1 is the header, row 2 the grey example

# the Rates tab: Hotel, Period, Room, 18 matrix columns, Whole unit, Note, then the automatic Currency and Check columns
RATE_CHECK = L(3 + 18 + 1 + 1 + 2)

# the Check column of each tab for the other rates (build_other asserts these), and how many rows each holds
OTHER_CHECKS = {"Attractions": ("M", 500), "Vehicles": ("E", 300), "Other costs": ("H", 300), "Guide costs": ("E", 60), "Arrival charges": ("C", 60), "Special requests": ("G", 500), "Expressway tolls": ("F", 600)}


def fill(hex_):
    return PatternFill("solid", fgColor=hex_)


def header(ws, row, cols):
    """cols: (name, width, colour, note or None). Writes the header row and widths."""
    for j, (name, width, colour, note) in enumerate(cols, start=1):
        c = ws.cell(row=row, column=j, value=name)
        c.font, c.fill = head_font, fill(colour)
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        ws.column_dimensions[L(j)].width = width
        if note:
            c.comment = Comment(note, "Rate sheet", width=320, height=120)
    ws.row_dimensions[row].height = 34
    ws.freeze_panes = None


def example(ws, values):
    for j, v in enumerate(values, start=1):
        c = ws.cell(row=2, column=j, value=v)
        c.font, c.fill = example_font, EXAMPLE_FILL
        if isinstance(v, date):
            c.number_format = "yyyy-mm-dd"


def autocols(ws, first_col, names, formulas, last_row, widths):
    """The grey automatic columns: a header, then a formula on each data row (the example row too)."""
    for k, (name, width) in enumerate(zip(names, widths)):
        j = first_col + k
        c = ws.cell(row=1, column=j, value=name)
        c.font, c.fill = head_font, fill(GREY)
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        c.comment = Comment("Filled in by the sheet. Do not type here; the sync ignores this column.", "Rate sheet", width=260, height=70)
        ws.column_dimensions[L(j)].width = width
        for r in range(2, last_row + 1):
            cell = ws.cell(row=r, column=j, value=formulas[k](r))
            cell.font, cell.fill = auto_font, AUTO_FILL


def lists(ws, rng, options, title, message):
    dv = DataValidation(type="list", formula1=f'"{options}"', allow_blank=True, showErrorMessage=True, errorTitle=title, error=message)
    ws.add_data_validation(dv)
    dv.add(rng)


def status_colours(ws, rng, first_cell):
    """Ticks green, warnings amber, stoppers orange (red is the brand colour, so never a status)."""
    ws.conditional_formatting.add(rng, FormulaRule(formula=[f'LEFT({first_cell},1)="✖"'], fill=fill("FED7AA"), font=Font(color="9A3412", bold=True)))
    ws.conditional_formatting.add(rng, FormulaRule(formula=[f'LEFT({first_cell},1)="⚠"'], fill=fill("FEF3C7"), font=Font(color="92400E")))
    ws.conditional_formatting.add(rng, FormulaRule(formula=[f'LEFT({first_cell},1)="✔"'], font=Font(color="15803D")))


# ---------------------------------------------------------------- Hotels
HOTEL_COLS = [
    ("Hotel", 34, RED, "The hotel exactly as it is in the system (spelling and capitals do not matter). A new hotel is added in the system first."),
    ("Currency", 10, RED, "USD or LKR: the currency every rate of this hotel is in."),
    ("Tax included", 10, RED, "yes or no: are government taxes already in the rates? Printed on the quotation. Leave blank if the hotel does not say."),
    ("Service charge included", 14, RED, "yes or no: is the service charge already in the rates? Leave blank if the hotel does not say."),
    ("Terms", 34, RED, "A free note, for example: Rates are net per room per night."),
    ("Status", 10, RED, "ACTIVE (quoted from, the default) or DRAFT (loaded but not quoted from yet)."),
    ("Extra bed", 10, BLUE, "Price of an extra bed per night, in the hotel's currency. Leave blank when there is none."),
    ("Baby cot", 10, BLUE, "Price of a baby cot per night. Leave blank when there is none."),
]
for n in (1, 2, 3):
    HOTEL_COLS += [
        (f"Child {n} from age", 9, BLUE, f"Child band {n}. The age the band starts at, counted in. 5 and 12 means ages 5 to 11."),
        (f"Child {n} under age", 9, BLUE, f"Child band {n}. The band is children UNDER this age. 5 and 12 means ages 5 to 11."),
        (f"Child {n} sharing", 11, BLUE, f"Child band {n}: the charge for a child sharing the parents' bed. Type FREE, a percent of the adult per-person rate such as 50%, or an amount per night such as 25. Blank = no rule."),
        (f"Child {n} extra bed", 11, BLUE, f"Child band {n}: the charge for a child in an extra bed. FREE, 50% or an amount per night. Blank = no rule."),
    ]
HOTEL_COLS += [
    ("Cancel days", 9, TEAL, "Free cancellation until this many days before arrival; after that the penalty applies. More rules go on the Cancellation & stay tab."),
    ("Cancel penalty %", 10, TEAL, "The penalty, as a percent, inside the days above (100 = the whole stay)."),
    ("Cancel basis", 12, TEAL, "WHOLE_STAY (the default) or FIRST_NIGHT."),
    ("Min stay from", 12, TEAL, "A minimum stay for peak dates: the first date it applies. More go on the Cancellation & stay tab."),
    ("Min stay to", 12, TEAL, "The last date it applies."),
    ("Min nights", 9, TEAL, "The minimum number of nights."),
]
HOTEL_AUTO = ["Rates run until", "Rate status"]


def build_hotels(wb, demo):
    ws = wb.create_sheet("Hotels")
    cols = HOTEL_COLS + [(n, w, GREY, None) for n, w in zip(HOTEL_AUTO, (14, 30))] + [("Last updated", 12, "9CA3AF", "For your own records. The sync ignores it."), ("Checked", 9, "9CA3AF", None), ("Comment", 30, "9CA3AF", None)]
    header(ws, 1, cols)
    names = [c[0] for c in cols]
    col = {n: L(names.index(n) + 1) for n in names}
    until, status = col["Rates run until"], col["Rate status"]

    example(ws, ["# Example: Riff Hikkaduwa", "USD", "yes", "yes", "Rates are net per room per night.", "ACTIVE", 35, 25, 2, 5, "FREE", "", 5, 12, "50%", 25, "", "", "", "", 21, 100, "WHOLE_STAY", date(2026, 12, 23), date(2027, 1, 10), 5])
    # the example's own auto cells: say what they will show
    ws[f"{until}2"], ws[f"{status}2"] = None, "example: ignored"
    for r in range(FIRST, HOTEL_ROWS + 1):
        ws[f"{until}{r}"] = f'=IF(A{r}="","",IFERROR(IF(COUNTIF(Periods!$A${FIRST}:$A${PERIOD_ROWS},A{r})=0,"",SUMPRODUCT(MAX((Periods!$A${FIRST}:$A${PERIOD_ROWS}=A{r})*Periods!$D${FIRST}:$D${PERIOD_ROWS}))),""))'
        ws[f"{status}{r}"] = (
            f'=IF(A{r}="","",IF({until}{r}="","– no periods yet",IF({until}{r}<TODAY(),"✖ rates ended "&TEXT({until}{r},"yyyy-mm-dd"),'
            f'IF({until}{r}-TODAY()<=60,"⚠ ends in "&({until}{r}-TODAY())&" days","✔ runs until "&TEXT({until}{r},"yyyy-mm-dd")))))'
        )
        for c in (until, status):
            ws[f"{c}{r}"].font, ws[f"{c}{r}"].fill = auto_font, AUTO_FILL
        ws[f"{until}{r}"].number_format = "yyyy-mm-dd"
    for c in (until, status):
        ws[f"{c}2"].font, ws[f"{c}2"].fill = example_font, EXAMPLE_FILL
    for r in range(FIRST, HOTEL_ROWS + 1):
        for c in ("Min stay from", "Min stay to", "Last updated"):
            ws[f"{col[c]}{r}"].number_format = "yyyy-mm-dd"
    # the optional blocks can be folded away with the small buttons above the column letters
    for n in names[names.index("Child 1 from age"): names.index("Child 3 extra bed") + 1] + names[names.index("Cancel days"): names.index("Min nights") + 1]:
        ws.column_dimensions[col[n]].outlineLevel = 1  # one by one, so each column keeps its own width
    ws.sheet_properties.outlinePr.summaryRight = False
    ws.freeze_panes = "B2"

    lists(ws, f"{col['Currency']}{FIRST}:{col['Currency']}{HOTEL_ROWS}", "USD,LKR", "Pick from the list", "Choose USD or LKR.")
    for name in ("Tax included", "Service charge included"):
        lists(ws, f"{col[name]}{FIRST}:{col[name]}{HOTEL_ROWS}", "yes,no", "Pick from the list", "Choose yes or no, or leave it blank.")
    lists(ws, f"{col['Status']}{FIRST}:{col['Status']}{HOTEL_ROWS}", "ACTIVE,DRAFT", "Pick from the list", "Choose ACTIVE or DRAFT.")
    lists(ws, f"{col['Cancel basis']}{FIRST}:{col['Cancel basis']}{HOTEL_ROWS}", "WHOLE_STAY,FIRST_NIGHT", "Pick from the list", "Choose WHOLE_STAY or FIRST_NIGHT.")
    for name in ("Extra bed", "Baby cot"):
        dv = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True, showErrorMessage=True, errorTitle="An amount", error="Type the price as a plain number, for example 35.")
        ws.add_data_validation(dv)
        dv.add(f"{col[name]}{FIRST}:{col[name]}{HOTEL_ROWS}")
    for name in [n for n in names if n.startswith("Child") and ("age" in n)]:
        dv = DataValidation(type="whole", operator="between", formula1="0", formula2="18", allow_blank=True, showErrorMessage=True, errorTitle="An age", error="Type a whole number of years, 0 to 18.")
        ws.add_data_validation(dv)
        dv.add(f"{col[name]}{FIRST}:{col[name]}{HOTEL_ROWS}")
    for name in ("Min stay from", "Min stay to"):
        dv = DataValidation(type="date", operator="greaterThan", formula1="43831", allow_blank=True, showErrorMessage=True, errorTitle="A date", error="Type a real date, for example 2026-12-23.")
        ws.add_data_validation(dv)
        dv.add(f"{col[name]}{FIRST}:{col[name]}{HOTEL_ROWS}")
    status_colours(ws, f"{status}{FIRST}:{status}{HOTEL_ROWS}", f"{status}{FIRST}")
    # a hotel listed twice
    ws.conditional_formatting.add(f"A{FIRST}:A{HOTEL_ROWS}", FormulaRule(formula=[f'AND(A{FIRST}<>"",COUNTIF($A${FIRST}:$A${HOTEL_ROWS},A{FIRST})>1)'], fill=fill("FED7AA")))
    return ws


# ---------------------------------------------------------------- Periods
def build_periods(wb):
    ws = wb.create_sheet("Periods")
    cols = [
        ("Hotel", 32, RED, "Pick the hotel from the list (it comes from the Hotels tab)."),
        ("Period", 24, RED, "The hotel's own name for the rate period, for example 1 Nov - 22 Dec 2026 or Peak. Used on the Rates tab."),
        ("From", 12, RED, "First day of the period (included)."),
        ("To", 12, RED, "Last day of the period (included)."),
        ("Market", 14, RED, "Blank for every guest. Or a market such as RUSSIA_CIS for a period only that market gets."),
    ]
    header(ws, 1, cols)
    example(ws, ["# Example: Riff Hikkaduwa", "1 Nov - 22 Dec 2026", date(2026, 11, 1), date(2026, 12, 22), ""])
    auto = ["Nights", "Check"]
    autocols(
        ws, 6, auto,
        [
            lambda r: f'=IF(OR(A{r}="",NOT(ISNUMBER(C{r})),NOT(ISNUMBER(D{r}))),"",D{r}-C{r}+1)',
            lambda r: (
                f'=IF(A{r}="","",IF(LEFT(A{r},1)="#","example: ignored",'
                f'IF(COUNTIF(Hotels!$A${FIRST}:$A${HOTEL_ROWS},A{r})=0,"✖ hotel is not on the Hotels tab",'
                f'IF(B{r}="","✖ give the period a name",'
                f'IF(OR(NOT(ISNUMBER(C{r})),NOT(ISNUMBER(D{r}))),"✖ give both dates",'
                f'IF(C{r}>D{r},"✖ From is after To",'
                f'IF(COUNTIFS($A${FIRST}:$A${PERIOD_ROWS},A{r},$B${FIRST}:$B${PERIOD_ROWS},B{r})>1,"✖ this period name is used twice for the hotel",'
                f'IF(COUNTIFS($A${FIRST}:$A${PERIOD_ROWS},A{r},$E${FIRST}:$E${PERIOD_ROWS},"="&E{r},$C${FIRST}:$C${PERIOD_ROWS},"<="&D{r},$D${FIRST}:$D${PERIOD_ROWS},">="&C{r})>1,"✖ overlaps another period of the hotel","✔"))))))))'
            ),
        ],
        PERIOD_ROWS, (9, 36),
    )
    ws["F2"], ws["G2"] = None, "example: ignored"
    for c in ("F2", "G2"):
        ws[c].font, ws[c].fill = example_font, EXAMPLE_FILL
    ws.cell(row=1, column=8, value="Checked").font = head_font
    ws.cell(row=1, column=9, value="Comment").font = head_font
    for j, w in ((8, 9), (9, 30)):
        ws.cell(row=1, column=j).fill = fill("9CA3AF")
        ws.column_dimensions[L(j)].width = w
    for r in range(FIRST, PERIOD_ROWS + 1):
        ws[f"C{r}"].number_format = ws[f"D{r}"].number_format = "yyyy-mm-dd"
    ws.freeze_panes = "B2"
    dv = DataValidation(type="list", formula1=f"Hotels!$A${FIRST}:$A${HOTEL_ROWS}", allow_blank=True, showErrorMessage=True, errorTitle="Pick the hotel", error="The hotel must be on the Hotels tab first.")
    ws.add_data_validation(dv)
    dv.add(f"A{FIRST}:A{PERIOD_ROWS}")
    for rng in (f"C{FIRST}:D{PERIOD_ROWS}",):
        dv = DataValidation(type="date", operator="greaterThan", formula1="43831", allow_blank=True, showErrorMessage=True, errorTitle="A date", error="Type a real date, for example 2026-12-23.")
        ws.add_data_validation(dv)
        dv.add(rng)
    status_colours(ws, f"G{FIRST}:G{PERIOD_ROWS}", f"G{FIRST}")
    return ws


# ---------------------------------------------------------------- Rooms
ROOM_CATEGORIES = "Standard,Superior,Deluxe,Suite,Villa,Family room,Chalet,Cottage,Cabana,Tent,Bungalow,Studio"


def build_rooms(wb):
    ws = wb.create_sheet("Rooms")
    cols = [
        ("Hotel", 32, RED, "Pick the hotel from the list."),
        ("Room", 30, RED, "The room type as the hotel names it, for example Deluxe Ocean View. Used on the Rates tab."),
        ("Category", 14, RED, "Pick from the list."),
        ("Pricing unit", 12, RED, "ROOM (rate per room, by occupancy) or UNIT (a whole villa or chalet per night: use the Whole unit column on the Rates tab)."),
        ("Units", 8, RED, "How many of this room the hotel has."),
        ("Max guests", 11, RED, None),
        ("Max adults", 11, RED, None),
        ("Max children", 12, RED, None),
        ("Max extra beds", 14, RED, "0 means none. Extra beds are only added to Single and Double rooms."),
        ("Notes", 40, RED, None),
    ]
    header(ws, 1, cols)
    example(ws, ["# Example: Riff Hikkaduwa", "Deluxe Ocean View", "Deluxe", "ROOM", 23, 3, 3, 2, 1, "Maximum 3 adults, or 2 adults and 1 child"])
    autocols(
        ws, 11, ["Check"],
        [lambda r: (
            f'=IF(A{r}="","",IF(LEFT(A{r},1)="#","example: ignored",'
            f'IF(COUNTIF(Hotels!$A${FIRST}:$A${HOTEL_ROWS},A{r})=0,"✖ hotel is not on the Hotels tab",'
            f'IF(B{r}="","✖ give the room a name",'
            f'IF(COUNTIFS($A${FIRST}:$A${ROOM_ROWS},A{r},$B${FIRST}:$B${ROOM_ROWS},B{r})>1,"✖ this room is listed twice for the hotel","✔")))))'
        )],
        ROOM_ROWS, (36,),
    )
    ws["K2"] = "example: ignored"
    ws["K2"].font, ws["K2"].fill = example_font, EXAMPLE_FILL
    for j, (name, w) in ((12, ("Checked", 9)), (13, ("Comment", 30))):
        c = ws.cell(row=1, column=j, value=name)
        c.font, c.fill = head_font, fill("9CA3AF")
        ws.column_dimensions[L(j)].width = w
    ws.freeze_panes = "C2"
    dv = DataValidation(type="list", formula1=f"Hotels!$A${FIRST}:$A${HOTEL_ROWS}", allow_blank=True, showErrorMessage=True, errorTitle="Pick the hotel", error="The hotel must be on the Hotels tab first.")
    ws.add_data_validation(dv)
    dv.add(f"A{FIRST}:A{ROOM_ROWS}")
    lists(ws, f"C{FIRST}:C{ROOM_ROWS}", ROOM_CATEGORIES, "Pick from the list", "Choose a category from the list.")
    lists(ws, f"D{FIRST}:D{ROOM_ROWS}", "ROOM,UNIT", "Pick from the list", "Choose ROOM or UNIT.")
    status_colours(ws, f"K{FIRST}:K{ROOM_ROWS}", f"K{FIRST}")
    return ws


# ---------------------------------------------------------------- Rates
def build_rates(wb):
    ws = wb.create_sheet("Rates")
    cols = [
        ("Hotel", 30, RED, "Pick the hotel from the list."),
        ("Period", 22, RED, "The hotel's period name, exactly as on the Periods tab."),
        ("Room", 26, RED, "The room type, exactly as on the Rooms tab."),
    ]
    matrix = []  # (header, letter)
    for plan, dark, _tint, long in PLANS:
        for occ, what in OCC:
            cols.append((f"{plan} {occ}", 11, dark, f"{plan} = {long}. {occ} = {what}. The rate per ROOM per night in the hotel's currency. Leave blank when the hotel does not offer it."))
            matrix.append(f"{plan} {occ}")
    cols.append(("Whole unit", 11, UNIT[0], "For a room that is a whole villa or chalet (pricing unit UNIT on the Rooms tab): the rate for the unit per night. Leave the meal plan columns blank for it."))
    matrix.append("Whole unit")
    cols.append(("Note", 26, RED, "Optional, kept with the rate."))
    header(ws, 1, cols)
    names = [c[0] for c in cols]
    letter = {n: L(names.index(n) + 1) for n in names}
    first_m, last_m = letter[matrix[0]], letter[matrix[-1]]
    note_col = letter["Note"]
    cur_at = len(cols) + 1
    chk_at = len(cols) + 2

    # the example row
    ex = ["# Example: Riff Hikkaduwa", "1 Nov - 22 Dec 2026", "Deluxe Ocean View"] + [""] * len(matrix) + ["Peak week extra on request"]
    for plan_occ, amount in (("BB Single", 150), ("BB Double", 180), ("BB Triple", 230), ("HB Double", 215)):
        ex[3 + matrix.index(plan_occ)] = amount
    example(ws, ex)

    plan_cols = {p: [letter[f"{p} {o}"] for o, _ in OCC] for p, *_ in PLANS}
    # the check, built from what is wrong most seriously first
    checks = []
    order = [p for p, *_ in PLANS]
    for a, b in zip(order, order[1:]):
        checks.append((f'AND(ISNUMBER({plan_cols[a][1]}{{r}}),ISNUMBER({plan_cols[b][1]}{{r}}),{plan_cols[a][1]}{{r}}>{plan_cols[b][1]}{{r}})', f"⚠ {a} Double is above {b} Double (still sent)"))
    for p in order:
        s, d, t = plan_cols[p]
        checks.append((f'AND(ISNUMBER({s}{{r}}),ISNUMBER({d}{{r}}),{s}{{r}}>{d}{{r}})', f"⚠ {p} Single is above {p} Double (still sent)"))
        checks.append((f'AND(ISNUMBER({d}{{r}}),ISNUMBER({t}{{r}}),{d}{{r}}>{t}{{r}})', f"⚠ {p} Double is above {p} Triple (still sent)"))

    checks.append((f'COUNTIFS($A${FIRST}:$A${RATE_ROWS + 1},$A{{r}},$B${FIRST}:$B${RATE_ROWS + 1},$B{{r}},$C${FIRST}:$C${RATE_ROWS + 1},$C{{r}})>1', "⚠ this hotel, period and room is on another row too: fine if the rows hold different rates"))

    def check(r):
        unit_room = f'SUMPRODUCT((Rooms!$A${FIRST}:$A${ROOM_ROWS}=$A{r})*(Rooms!$B${FIRST}:$B${ROOM_ROWS}=$C{r})*(Rooms!$D${FIRST}:$D${ROOM_ROWS}="UNIT"))>0'
        tail = '"✔"'
        for cond, msg in reversed(checks):
            tail = f'IF({cond.format(r=r)},"{msg}",{tail})'
        return (
            f'=IF($A{r}="","",IF(LEFT($A{r},1)="#","example: ignored",'
            f'IF(COUNTIF(Hotels!$A${FIRST}:$A${HOTEL_ROWS},$A{r})=0,"✖ hotel is not on the Hotels tab",'
            f'IF(COUNTIFS(Periods!$A${FIRST}:$A${PERIOD_ROWS},$A{r},Periods!$B${FIRST}:$B${PERIOD_ROWS},$B{r})=0,"✖ period is not on the Periods tab for this hotel",'
            f'IF(COUNTIFS(Rooms!$A${FIRST}:$A${ROOM_ROWS},$A{r},Rooms!$B${FIRST}:$B${ROOM_ROWS},$C{r})=0,"✖ room is not on the Rooms tab for this hotel",'
            f'IF(COUNT(${first_m}{r}:${last_m}{r})=0,"– no rates entered yet",'
            f'IF(AND({unit_room},COUNT(${first_m}{r}:{plan_cols["UAI"][2]}{r})>0),"✖ priced per unit: use Whole unit only",'
            f'IF(AND(NOT({unit_room}),COUNT(${letter["Whole unit"]}{r})>0),"✖ priced per room: use the meal plan columns",'
            f'{tail}))))))))'
        )

    autocols(
        ws, cur_at, ["Currency", "Check"],
        [
            lambda r: f'=IF($A{r}="","",IFERROR(VLOOKUP($A{r},Hotels!$A${FIRST}:$B${HOTEL_ROWS},2,FALSE),""))',
            check,
        ],
        RATE_ROWS + 1, (9, 46),
    )
    ws.cell(row=2, column=cur_at, value="").font = example_font
    ws.cell(row=2, column=chk_at, value="example: ignored")
    for j in (cur_at, chk_at):
        ws.cell(row=2, column=j).font, ws.cell(row=2, column=j).fill = example_font, EXAMPLE_FILL
    for j, (name, w) in ((chk_at + 1, ("Checked", 9)), (chk_at + 2, ("Comment", 30))):
        c = ws.cell(row=1, column=j, value=name)
        c.font, c.fill = head_font, fill("9CA3AF")
        ws.column_dimensions[L(j)].width = w
    check_letter = L(chk_at)
    assert check_letter == RATE_CHECK, (check_letter, RATE_CHECK)

    for r in range(2, RATE_ROWS + 2):
        for m in matrix:
            ws[f"{letter[m]}{r}"].number_format = "#,##0.00"
    ws.freeze_panes = "D2"

    # banding by meal plan, so the 19 columns read as groups
    for plan, dark, tint, _ in PLANS:
        a, c = plan_cols[plan][0], plan_cols[plan][2]
        ws.conditional_formatting.add(f"{a}{FIRST}:{c}{RATE_ROWS + 1}", FormulaRule(formula=["TRUE"], fill=fill(tint), stopIfTrue=False))
    ws.conditional_formatting.add(f"{letter['Whole unit']}{FIRST}:{letter['Whole unit']}{RATE_ROWS + 1}", FormulaRule(formula=["TRUE"], fill=fill(UNIT[1])))
    status_colours(ws, f"{check_letter}{FIRST}:{check_letter}{RATE_ROWS + 1}", f"{check_letter}{FIRST}")
    # a problem shows on the hotel cell too, which stays in view when scrolling right
    ws.conditional_formatting.add(f"A{FIRST}:C{RATE_ROWS + 1}", FormulaRule(formula=[f'LEFT(${check_letter}{FIRST},1)="✖"'], fill=fill("FED7AA")))
    ws.conditional_formatting.add(f"A{FIRST}:C{RATE_ROWS + 1}", FormulaRule(formula=[f'LEFT(${check_letter}{FIRST},1)="⚠"'], fill=fill("FEF3C7")))

    dv = DataValidation(type="list", formula1=f"Hotels!$A${FIRST}:$A${HOTEL_ROWS}", allow_blank=True, showErrorMessage=True, errorTitle="Pick the hotel", error="The hotel must be on the Hotels tab first.")
    ws.add_data_validation(dv)
    dv.add(f"A{FIRST}:A{RATE_ROWS + 1}")
    for rng, source, what in ((f"B{FIRST}:B{RATE_ROWS + 1}", f"Periods!$B${FIRST}:$B${PERIOD_ROWS}", "period"), (f"C{FIRST}:C{RATE_ROWS + 1}", f"Rooms!$B${FIRST}:$B${ROOM_ROWS}", "room")):
        dv = DataValidation(type="list", formula1=source, allow_blank=True, showErrorMessage=True, errorStyle="warning", errorTitle=f"Check the {what}", error=f"This {what} is not on its tab yet. Add it there first, or the row is skipped.")
        ws.add_data_validation(dv)
        dv.add(rng)
    dv = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True, showErrorMessage=True, errorTitle="An amount", error="Type the rate as a plain number, for example 180 or 180.50.")
    ws.add_data_validation(dv)
    dv.add(f"{first_m}{FIRST}:{last_m}{RATE_ROWS + 1}")
    return ws


# ---------------------------------------------------------------- the optional long tabs
LONG_TABS = {
    "Supplements": (
        [("Hotel", 32), ("Kind", 14), ("Label", 36), ("Amount", 12), ("Unit", 12), ("Compulsory", 12), ("Applies on", 12), ("Note", 30), ("Checked", 9), ("Comment", 30)],
        ["# Example: Riff Hikkaduwa", "GALA_DINNER", "Christmas Eve dinner", 100, "PER_PERSON", "yes", date(2026, 12, 24), "", "", ""],
        {"Kind": "EXTRA_BED,BABY_COT,BREAKFAST,LUNCH,DINNER,GALA_DINNER,OTHER", "Unit": "PER_NIGHT,PER_PERSON,PER_STAY", "Compulsory": "yes,no"},
    ),
    "Child policy": (
        [("Hotel", 32), ("Applies to", 15), ("Age from", 10), ("Age to", 10), ("Bed arrangement", 16), ("Meal plan", 11), ("Charge", 10), ("Percent", 9), ("Amount", 10), ("Note", 36), ("Checked", 9), ("Comment", 30)],
        ["# Example: Riff Hikkaduwa", "MEALS", 5, 12, "", "HB", "PERCENT", 50, "", "Half of the adult dinner price", "", ""],
        {"Applies to": "ACCOMMODATION,MEALS", "Bed arrangement": "SHARING,EXTRA_BED", "Meal plan": "RO,BB,HB,FB,AI,UAI", "Charge": "FREE,PERCENT,FIXED"},
    ),
    "Cancellation & stay": (
        [("Rule", 14), ("Hotel", 32), ("Period", 22), ("Within days", 12), ("Penalty percent", 14), ("Penalty basis", 14), ("From", 12), ("To", 12), ("Min nights", 11), ("Note", 36), ("Checked", 9), ("Comment", 30)],
        ["# Example: CANCELLATION", "Riff Hikkaduwa", "", 7, 50, "FIRST_NIGHT", "", "", "", "A second, stricter rule inside 7 days", "", ""],
        {"Rule": "CANCELLATION,MIN_STAY"},
    ),
}


def build_long(wb, name):
    cols, ex, enums = LONG_TABS[name]
    ws = wb.create_sheet(name)
    header(ws, 1, [(n, w, "6B7280", None) for n, w in cols])
    example(ws, ex)
    names = [n for n, _ in cols]
    for opt_name, options in enums.items():
        letter = L(names.index(opt_name) + 1)
        lists(ws, f"{letter}{FIRST}:{letter}2000", options, "Pick from the list", "Choose one of the values in the drop-down list.")
    for opt_name in ("Applies on", "From", "To"):
        if opt_name in names:
            letter = L(names.index(opt_name) + 1)
            for r in range(FIRST, 2001):
                ws[f"{letter}{r}"].number_format = "yyyy-mm-dd"
    ws.freeze_panes = "A2"
    ws.sheet_properties.tabColor = "9CA3AF"
    return ws


# ---------------------------------------------------------------- Coverage
def build_coverage(wb):
    ws = wb.create_sheet("Coverage")
    ws["A1"] = "Which months have a rate period"
    ws["A1"].font = Font(name=FONT, bold=True, size=14, color=BRAND)
    ws["A2"] = "A dot means the hotel has a period on the Periods tab for that month. A pale orange cell is a month with no period yet: the rates there have run out. This tab is automatic and is never read by the sync."
    ws["A2"].font = Font(name=FONT, size=10, color=MUTED)
    ws["A2"].alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("A2:N2")
    ws.row_dimensions[2].height = 42
    ws["A4"], ws["B4"] = "Hotel", "Status"
    months = 24
    for c in ("A4", "B4"):
        ws[c].font, ws[c].fill = head_font, fill(GREY)
    ws.column_dimensions["A"].width = 32
    ws.column_dimensions["B"].width = 38
    for k in range(months):
        c = ws.cell(row=4, column=3 + k, value=f"=EDATE(DATE(YEAR(TODAY()),MONTH(TODAY()),1),{k})")
        c.number_format = "mmm yy"
        c.font, c.fill = head_font, fill(TEAL)
        c.alignment = Alignment(horizontal="center")
        ws.column_dimensions[L(3 + k)].width = 7.5
    for r in range(5, 5 + 60):
        src = r - 5 + FIRST
        ws[f"A{r}"] = f'=IF(Hotels!A{src}="","",Hotels!A{src})'
        ws[f"B{r}"] = f'=IF(A{r}="","",Hotels!{L(len(HOTEL_COLS) + 2)}{src})'
        ws[f"A{r}"].font = body_font
        ws[f"B{r}"].font = auto_font
        for k in range(months):
            col = L(3 + k)
            ws[f"{col}{r}"] = (
                f'=IF($A{r}="","",IF(SUMPRODUCT((Periods!$A${FIRST}:$A${PERIOD_ROWS}=$A{r})*(Periods!$C${FIRST}:$C${PERIOD_ROWS}<=EOMONTH({col}$4,0))*(Periods!$D${FIRST}:$D${PERIOD_ROWS}>={col}$4))>0,"●",""))'
            )
            ws[f"{col}{r}"].alignment = Alignment(horizontal="center")
            ws[f"{col}{r}"].font = Font(name=FONT, size=10, color="15803D")
    last = L(2 + months)
    rng = f"C5:{last}64"
    ws.conditional_formatting.add(rng, FormulaRule(formula=['C5="●"'], fill=fill("DCFCE7")))
    ws.conditional_formatting.add(rng, FormulaRule(formula=['AND($A5<>"",C5="")'], fill=fill("FED7AA")))
    status_colours(ws, "B5:B64", "B5")
    ws.freeze_panes = "C5"
    ws.sheet_properties.tabColor = TEAL
    return ws


# ---------------------------------------------------------------- Start here
def build_start(wb):
    ws = wb.active
    ws.title = "Start here"
    ws.sheet_properties.tabColor = BRAND
    ws.column_dimensions["A"].width = 3
    ws.column_dimensions["B"].width = 30
    ws.column_dimensions["C"].width = 96
    ws.sheet_view.showGridLines = False

    def put(row, col, value, bold=False, size=10, color=INK, wrap=True, fill_=None, italic=False):
        c = ws.cell(row=row, column=col, value=value)
        c.font = Font(name=FONT, bold=bold, size=size, color=color, italic=italic)
        c.alignment = Alignment(wrap_text=wrap, vertical="top")
        if fill_:
            c.fill = fill(fill_)
        return c

    put(1, 2, "Serene Travels · rate sheet", bold=True, size=18, color=BRAND, wrap=False)
    put(2, 2, "Fill in the rates here: the hotels, and (on the blue tabs) the attractions, vehicles, guides, arrival charges, group special requests and expressway tolls. The system reads this sheet every night (and when Head Office presses Sync now) and updates the rates. Nothing is typed into the system twice.", color=MUTED)
    ws.merge_cells("B2:C2")
    ws.row_dimensions[2].height = 30

    r = 4
    put(r, 2, "Updating a rate: the four steps", bold=True, size=12, wrap=False)
    steps = [
        ("1  Hotels", "The hotel is listed once: its currency, whether tax and service charge are in the rates, and (if it has them) the extra bed, baby cot, child, cancellation and minimum-stay terms."),
        ("2  Periods", "One row for each of the hotel's own rate periods, with the dates. A new season is a new row; an old one can stay."),
        ("3  Rooms", "One row for each room type the hotel sells, once. Pick the category."),
        ("4  Rates", "One row for each hotel, period and room. Type the rate per room per night in the meal plan and occupancy columns that the hotel offers; leave the others blank."),
    ]
    for k, (a, b) in enumerate(steps, start=1):
        put(r + k, 2, a, bold=True)
        put(r + k, 3, b)
        ws.row_dimensions[r + k].height = 30
    r += len(steps) + 2

    put(r, 2, "The other rates: the blue tabs", bold=True, size=12, wrap=False)
    other = [
        ("Attractions", "One row per attraction: the entry fees by nationality, the child fee, the group price, the guide fee, the jeep hire and the Tuk Tuk fare."),
        ("Vehicles", "The rate per km of a vehicle type, by season (blank season = the all-year Standard rate)."),
        ("Other costs", "Mileage rate, guide accommodation, miscellaneous costs, site tour packages and promotion values: pick the kind in the first column."),
        ("Guide costs", "The daily fee and the accommodation charge of the driver, the chauffeur guide and the national guide."),
        ("Arrival charges", "The default price of each arrival-day charge (airport parking, garland, paging board...)."),
        ("Special requests", "The conference and gala dinner prices of hotels and restaurants: the package and each add-on."),
        ("Expressway tolls", "The toll of a journey for each vehicle category. Only journeys already held can be updated."),
    ]
    for k, (a, b) in enumerate(other, start=1):
        put(r + k, 2, a, bold=True, fill_="E8EEF4")
        put(r + k, 3, b)
    put(r + len(other) + 1, 2, "The rules", bold=True)
    put(r + len(other) + 1, 3, "A blank cell or a row you leave out changes nothing. A new amount closes the old rate the day before its Effective from date (blank = today in Sri Lanka) and keeps it as history. Names must already be in the system; a row with a problem is skipped and listed on the Rate sync page.")
    ws.row_dimensions[r + len(other) + 1].height = 44
    r += len(other) + 3

    put(r, 2, "A rate changes", bold=True, size=12, wrap=False)
    put(r + 1, 2, "Same period, new price", bold=True)
    put(r + 1, 3, "Overtype the amount. The old rate is closed and the new one opened; the old one is kept as history.")
    put(r + 2, 2, "A new season", bold=True)
    put(r + 2, 3, "Add the period on the Periods tab. Then on the Rates tab copy the old season's rows (select them, copy, paste below), change the Period to the new one and overtype the prices.")
    put(r + 3, 2, "A rate that ends", bold=True)
    put(r + 3, 3, "A hotel rate: blank the cell. The system only flags it for Head Office; it never ends a rate by itself. On the blue tabs a blank cell changes nothing.")
    r += 5

    put(r, 2, "Colours", bold=True, size=12, wrap=False)
    legend = [
        (RED, "Red header", "Type here. These columns are read by the system."),
        (BLUE, "Blue header", "Optional terms of the hotel: extras, children and cancellation. Leave blank when the hotel has none."),
        (TEAL, "Teal header", "Optional rules: cancellation and minimum stay."),
        (GREY, "Grey header", "Automatic. Do not type here. These columns check your work."),
        ("9CA3AF", "Light grey header", "For your own notes (Checked, Comment, Last updated). The system ignores them."),
    ]
    for k, (colour, name, text) in enumerate(legend, start=1):
        put(r + k, 2, name, bold=True, color="FFFFFF", fill_=colour)
        put(r + k, 3, text)
    put(r + len(legend) + 1, 2, "Pale beige row", bold=True, fill_="F4F1EE")
    put(r + len(legend) + 1, 3, "The example under each header. Its first cell starts with #, so the system skips it. Delete it or leave it.")
    put(r + len(legend) + 2, 2, "✔  ⚠  ✖", bold=True)
    put(r + len(legend) + 2, 3, "In the Check columns: ✔ is fine. ⚠ looks odd (for example a Single above a Double) but is still sent. ✖ would be skipped by the system: fix it. Blank cells and – are just not filled in yet.")
    ws.row_dimensions[r + len(legend) + 2].height = 30
    r += len(legend) + 4

    put(r, 2, "Good to know", bold=True, size=12, wrap=False)
    notes = [
        "Rates are per room per night in the hotel's own currency, set on the Hotels tab (the Rates tab shows it in the grey Currency column).",
        "Meal plans: RO room only, BB bed and breakfast, HB half board, FB full board, AI all inclusive, UAI ultra all inclusive.",
        "Dates: type them as dates (2026-12-23 or 23/12/2026). The cell shows them as 2026-12-23.",
        "A hotel must already be in the system; the Hotels tab only holds its rate terms. Use the drop-down in the Hotel columns so the spelling matches.",
        "Rows with a problem are reported by tab and row and skipped; everything else still goes in. The Rate sync page shows exactly what changed.",
        "More than three child age bands, a second cancellation rule, gala dinners or meal prices for children go on the grey tabs at the end (Supplements, Child policy, Cancellation & stay).",
        "Put a hotel's extra bed and baby cot price in one place only: on its Hotels row, or on the Supplements tab, not both.",
        "Need more rows? Select the last row of a tab and drag its bottom-right corner down, or copy it and paste below.",
    ]
    for k, text in enumerate(notes, start=1):
        put(r + k, 2, "•", color=BRAND, wrap=False).alignment = Alignment(horizontal="right", vertical="top")
        put(r + k, 3, text)
        ws.row_dimensions[r + k].height = 30 if len(text) > 95 else 16
    r += len(notes) + 2

    put(r, 2, "Health check", bold=True, size=12, wrap=False)
    rows = [
        ("Hotels listed", f'=COUNTA(Hotels!A{FIRST}:A{HOTEL_ROWS})'),
        ("…of them draft (not quoted from)", f'=COUNTIF(Hotels!F{FIRST}:F{HOTEL_ROWS},"DRAFT")'),
        ("Hotels whose rates end within 60 days", f'=COUNTIF(Hotels!{L(len(HOTEL_COLS) + 2)}{FIRST}:{L(len(HOTEL_COLS) + 2)}{HOTEL_ROWS},"⚠*")'),
        ("Hotels whose rates have ended", f'=COUNTIF(Hotels!{L(len(HOTEL_COLS) + 2)}{FIRST}:{L(len(HOTEL_COLS) + 2)}{HOTEL_ROWS},"✖*")'),
        ("Periods", f'=COUNTA(Periods!A{FIRST}:A{PERIOD_ROWS})'),
        ("Rooms", f'=COUNTA(Rooms!A{FIRST}:A{ROOM_ROWS})'),
        ("Rate rows (hotel, period, room)", f'=COUNTA(Rates!A{FIRST}:A{RATE_ROWS + 1})'),
        ("Rates entered", f"=COUNT(Rates!D{FIRST}:V{RATE_ROWS + 1})"),
        ("Rows the system would skip (✖)", f'=COUNTIF(Rates!{RATE_CHECK}{FIRST}:{RATE_CHECK}{RATE_ROWS + 1},"✖*")+COUNTIF(Periods!G{FIRST}:G{PERIOD_ROWS},"✖*")+COUNTIF(Rooms!K{FIRST}:K{ROOM_ROWS},"✖*")'),
        ("Rows to look at (⚠)", f'=COUNTIF(Rates!{RATE_CHECK}{FIRST}:{RATE_CHECK}{RATE_ROWS + 1},"⚠*")'),
        ("Other rates entered", "=" + "+".join(f"COUNTA('{tab}'!A{FIRST}:A{n})" for tab, (_, n) in OTHER_CHECKS.items())),
        ("Other rate rows the system would skip (✖)", "=" + "+".join(f"COUNTIF('{tab}'!{c}{FIRST}:{c}{n},\"✖*\")" for tab, (c, n) in OTHER_CHECKS.items())),
    ]
    for k, (name, formula) in enumerate(rows, start=1):
        put(r + k, 2, name)
        c = put(r + k, 3, formula, bold=True, wrap=False)
        c.alignment = Alignment(horizontal="left")
    skip_row = r + 9
    ws.conditional_formatting.add(f"C{skip_row}", FormulaRule(formula=[f"C{skip_row}>0"], fill=fill("FED7AA"), font=Font(color="9A3412", bold=True)))
    ws.conditional_formatting.add(f"C{skip_row + 1}", FormulaRule(formula=[f"C{skip_row + 1}>0"], fill=fill("FEF3C7")))
    ws.conditional_formatting.add(f"C{r + 4}", FormulaRule(formula=[f"C{r + 4}>0"], fill=fill("FED7AA"), font=Font(color="9A3412", bold=True)))
    ws.conditional_formatting.add(f"C{r + 12}", FormulaRule(formula=[f"C{r + 12}>0"], fill=fill("FED7AA"), font=Font(color="9A3412", bold=True)))
    ws.conditional_formatting.add(f"C{r + 3}", FormulaRule(formula=[f"C{r + 3}>0"], fill=fill("FEF3C7")))
    return ws


# ---------------------------------------------------------------- demo data
def fill_demo(wb):
    """Invented hotels, to try the layout and the sync with. Never real rates."""
    h = wb["Hotels"]
    names = [c.value for c in h[1]]
    at = {n: i + 1 for i, n in enumerate(names)}

    def hotel(row, vals):
        for k, v in vals.items():
            c = h.cell(row=row, column=at[k], value=v)
            c.font = body_font
            if isinstance(v, date):
                c.number_format = "yyyy-mm-dd"

    hotel(3, {"Hotel": "Demo Colombo Harbour Hotel", "Currency": "USD", "Tax included": "yes", "Service charge included": "yes", "Terms": "Net per room per night.", "Status": "ACTIVE", "Extra bed": 40, "Baby cot": 10,
              "Child 1 from age": 0, "Child 1 under age": 5, "Child 1 sharing": "FREE", "Child 1 extra bed": "FREE", "Child 2 from age": 5, "Child 2 under age": 12, "Child 2 sharing": "50%", "Child 2 extra bed": 25,
              "Cancel days": 14, "Cancel penalty %": 100, "Min stay from": date(2026, 12, 23), "Min stay to": date(2027, 1, 5), "Min nights": 3})
    hotel(4, {"Hotel": "Demo Galle Fort Residence", "Currency": "USD", "Tax included": "no", "Service charge included": "no", "Terms": "Plus 10% service charge and taxes.", "Status": "ACTIVE", "Extra bed": 30,
              "Child 1 from age": 5, "Child 1 under age": 12, "Child 1 sharing": "FREE", "Child 1 extra bed": "50%", "Cancel days": 21, "Cancel penalty %": 100})
    hotel(5, {"Hotel": "Demo Kandy Hills Villa", "Currency": "LKR", "Tax included": "yes", "Service charge included": "yes", "Terms": "Whole villa per night.", "Status": "DRAFT"})

    p = wb["Periods"]
    for i, row in enumerate([
        ("Demo Colombo Harbour Hotel", "Low", date(2026, 5, 1), date(2026, 10, 31), ""),
        ("Demo Colombo Harbour Hotel", "Peak", date(2026, 11, 1), date(2027, 4, 30), ""),
        ("Demo Galle Fort Residence", "All year", date(2026, 5, 1), date(2027, 4, 30), ""),
        ("Demo Kandy Hills Villa", "Season", date(2026, 11, 1), date(2027, 3, 31), ""),
    ], start=FIRST):
        for j, v in enumerate(row, start=1):
            c = p.cell(row=i, column=j, value=v)
            c.font = body_font
            if isinstance(v, date):
                c.number_format = "yyyy-mm-dd"

    r = wb["Rooms"]
    for i, row in enumerate([
        ("Demo Colombo Harbour Hotel", "Deluxe Harbour View", "Deluxe", "ROOM", 20, 3, 3, 2, 1, ""),
        ("Demo Colombo Harbour Hotel", "Executive Suite", "Suite", "ROOM", 5, 4, 3, 2, 1, ""),
        ("Demo Galle Fort Residence", "Courtyard Room", "Superior", "ROOM", 12, 3, 3, 1, 1, ""),
        ("Demo Kandy Hills Villa", "Hill Villa", "Villa", "UNIT", 1, 6, 4, 2, 0, "Sleeps six"),
    ], start=FIRST):
        for j, v in enumerate(row, start=1):
            r.cell(row=i, column=j, value=v).font = body_font

    rt = wb["Rates"]
    heads = [c.value for c in rt[1]]
    rate_at = {n: i + 1 for i, n in enumerate(heads)}
    for i, (hotel_name, period, room, prices, note) in enumerate([
        ("Demo Colombo Harbour Hotel", "Low", "Deluxe Harbour View", {"BB Single": 90, "BB Double": 110, "BB Triple": 140, "HB Double": 135}, ""),
        ("Demo Colombo Harbour Hotel", "Peak", "Deluxe Harbour View", {"BB Single": 130, "BB Double": 160, "BB Triple": 200, "HB Double": 195, "FB Double": 225}, "peak"),
        ("Demo Colombo Harbour Hotel", "Peak", "Executive Suite", {"BB Single": 220, "BB Double": 250, "BB Triple": 310}, ""),
        ("Demo Galle Fort Residence", "All year", "Courtyard Room", {"RO Single": 95, "RO Double": 105, "BB Single": 105, "BB Double": 125, "HB Double": 160}, ""),
        ("Demo Kandy Hills Villa", "Season", "Hill Villa", {"Whole unit": 45000}, ""),
    ], start=FIRST):
        rt.cell(row=i, column=1, value=hotel_name).font = body_font
        rt.cell(row=i, column=2, value=period).font = body_font
        rt.cell(row=i, column=3, value=room).font = body_font
        for k, v in prices.items():
            rt.cell(row=i, column=rate_at[k], value=v).font = body_font
        if note:
            rt.cell(row=i, column=rate_at["Note"], value=note).font = body_font


# ---------------------------------------------------------------- the other rates (ADR 0079)
OTHER_ROWS = 300
OTHER_COLOUR = "3B5B7A"
CHECK_WIDTH = 34


def other_tab(wb, name, cols, ex, check, rows=OTHER_ROWS, enums=None, dates=(), money_cols=(), extra_auto=None):
    """One of the optional tabs for the rates besides the hotels: red headers are what the sync needs, blue ones are the amounts, then the grey automatic columns.

    extra_auto: (header, width, formula) columns that come before Check (the currency of a mixed tab).
    """
    ws = wb.create_sheet(name)
    header(ws, 1, cols)
    example(ws, ex)
    names = [c[0] for c in cols]
    for opt_name, options in (enums or {}).items():
        letter = L(names.index(opt_name) + 1)
        lists(ws, f"{letter}{FIRST}:{letter}{rows}", options, "Pick from the list", "Choose one of the values in the drop-down list.")
    for opt_name in dates:
        letter = L(names.index(opt_name) + 1)
        for r in range(FIRST, rows + 1):
            ws[f"{letter}{r}"].number_format = "yyyy-mm-dd"
    for opt_name in money_cols:
        letter = L(names.index(opt_name) + 1)
        for r in range(FIRST, rows + 1):
            ws[f"{letter}{r}"].number_format = "#,##0.00"
    # the grey example row (its first cell starts with #) is not checked
    skip_example = lambda f: (lambda r: f'=IF(LEFT(A{r},1)="#","",{f(r)[1:]})')
    auto = [(h, w, skip_example(f)) for h, w, f in (extra_auto or [])] + [("Check", CHECK_WIDTH, skip_example(check))]
    first_auto = len(cols) + 1
    autocols(ws, first_auto, [a[0] for a in auto], [a[2] for a in auto], rows, [a[1] for a in auto])
    check_letter = L(first_auto + len(auto) - 1)
    status_colours(ws, f"{check_letter}2:{check_letter}{rows}", f"{check_letter}2")
    ws.freeze_panes = "A2"
    ws.sheet_properties.tabColor = OTHER_COLOUR
    return ws, check_letter


def build_other(wb):
    """The seven optional tabs. Returns each tab's Check column letter, for the health check on Start here."""
    checks = {}
    fee_note = "Blank leaves the fee as it is in the system; it never removes one."
    cols = [
        ("Destination", 22, RED, "The place of the attraction. Only needed when two attractions have the same name."),
        ("Attraction", 36, RED, "The attraction exactly as it is in the system (spelling and capitals do not matter). A new attraction is added in the system first."),
        ("Entry fee Foreign", 12, BLUE, "Entry fee per foreign guest, US dollars. " + fee_note),
        ("Entry fee SAARC", 12, BLUE, "Entry fee per SAARC guest, US dollars. " + fee_note),
        ("Entry fee Local", 12, BLUE, "Entry fee per local guest, US dollars. " + fee_note),
        ("Child fee", 10, BLUE, "The fee for a child, US dollars, where children pay differently. " + fee_note),
        ("Group price", 11, BLUE, "For an attraction priced for a group: the price of the group, US dollars. " + fee_note),
        ("Extra person", 11, BLUE, "For a group-priced attraction: the price of each guest above the group size, US dollars."),
        ("Guide fee", 10, BLUE, "The guide's own entry fee, US dollars. " + fee_note),
        ("Jeep hire", 10, BLUE, "A safari: the hire of one jeep, US dollars. " + fee_note),
        ("Tuk Tuk fare (LKR)", 12, BLUE, "The Tuk Tuk fare in Sri Lankan rupees, for the attractions that need a Tuk Tuk decision."),
        ("Effective from", 13, TEAL, "The first day the new fees apply. Blank means today (Sri Lanka). The old fee ends the day before, and stays as history."),
    ]
    ex = ["# Example: Sigiriya", "Sigiriya Rock Fortress", 36, 18, 3, "", "", "", 5, "", "", date(2027, 1, 1)]
    chk = lambda r: (
        f'=IF(B{r}="","",IF(COUNTA(C{r}:K{r})=0,"– no fee entered",IF(COUNT(C{r}:K{r})<COUNTA(C{r}:K{r}),"✖ a fee is not a number",IF(MIN(C{r}:K{r})<0,"✖ a fee is negative",'
        f'IF(OR(AND(ISNUMBER(C{r}),ISNUMBER(D{r}),D{r}>C{r}),AND(ISNUMBER(D{r}),ISNUMBER(E{r}),E{r}>D{r})),"⚠ a lower class pays more than a higher one","✔")))))'
    )
    _, checks["Attractions"] = other_tab(wb, "Attractions", cols, ex, chk, rows=500, dates=("Effective from",), money_cols=[c[0] for c in cols[2:11]])

    cols = [
        ("Vehicle type", 30, RED, "The vehicle type exactly as it is in the system, for example Car or Mini Coach."),
        ("Season", 16, RED, "The season the rate is for (Standard, Peak...). Blank means the all-year Standard rate."),
        ("Rate per km (LKR)", 16, BLUE, "Rupees per kilometre."),
        ("Effective from", 13, TEAL, "The first day the new rate applies. Blank means today (Sri Lanka). The old rate ends the day before."),
    ]
    ex = ["# Example: Car", "Standard", 95, date(2027, 1, 1)]
    chk = lambda r: f'=IF(A{r}="","",IF(NOT(ISNUMBER(C{r})),"✖ the rate is not a number",IF(C{r}<=0,"⚠ the rate is zero","✔")))'
    _, checks["Vehicles"] = other_tab(wb, "Vehicles", cols, ex, chk, dates=("Effective from",), money_cols=("Rate per km (LKR)",))

    cols = [
        ("Rate", 24, RED, "Which rate: Mileage rate (per km, for the extra distance when meals are bought outside), Guide accommodation (per night), Miscellaneous cost, Site tour package or Promotion value."),
        ("For", 30, RED, "What it is for: the cost's name, the package, the promotion, or the destination for guide accommodation (blank = everywhere). Leave blank for the mileage rate."),
        ("Season", 14, BLUE, "Guide accommodation only: Standard (blank) or another season."),
        ("Guests", 12, BLUE, "Miscellaneous costs only: LOCAL, SAARC or FOREIGN when the cost differs by nationality. Blank = all guests."),
        ("Amount", 13, RED, "In the currency shown in the grey Currency column: rupees for the mileage rate and guide accommodation, US dollars for costs and packages, and for a promotion a percent (percentage promotions) or US dollars."),
        ("Effective from", 13, TEAL, "The first day the new amount applies. Blank means today (Sri Lanka)."),
    ]
    ex = ["# Example: Guide accommodation", "Kandy", "Standard", "", 6000, date(2027, 1, 1)]
    currency = lambda r: (
        f'=IF(A{r}="","",IF(OR(A{r}="Mileage rate",A{r}="Guide accommodation"),"LKR",IF(OR(A{r}="Miscellaneous cost",A{r}="Site tour package"),"USD",IF(A{r}="Promotion value","% or USD","?"))))'
    )
    chk = lambda r: (
        f'=IF(A{r}="","",IF(NOT(ISNUMBER(E{r})),"✖ the amount is not a number",IF(AND(A{r}<>"Mileage rate",A{r}<>"Guide accommodation",B{r}=""),"✖ say what it is for",'
        f'IF(AND(A{r}="Mileage rate",B{r}<>""),"✖ the mileage rate has no For",IF(AND(C{r}<>"",A{r}<>"Guide accommodation"),"✖ Season is only for guide accommodation",'
        f'IF(AND(D{r}<>"",A{r}<>"Miscellaneous cost"),"✖ Guests is only for miscellaneous costs","✔"))))))'
    )
    _, checks["Other costs"] = other_tab(
        wb, "Other costs", cols, ex, chk, enums={"Rate": "Mileage rate,Guide accommodation,Miscellaneous cost,Site tour package,Promotion value", "Guests": "LOCAL,SAARC,FOREIGN"},
        dates=("Effective from",), money_cols=("Amount",), extra_auto=[("Currency", 12, currency)],
    )

    cols = [
        ("Guide choice", 18, RED, "The guide choice of the transport step: Driver, Chauffeur guide or National guide."),
        ("Person", 18, RED, "Who is paid: Driver, Chauffeur guide or National guide. Blank = the same as the guide choice. A National guide choice also pays the Driver an accommodation line."),
        ("Charge", 16, RED, "FEE (for each day of the tour) or ACCOMMODATION (for each night)."),
        ("Amount (LKR)", 14, BLUE, "Sri Lankan rupees."),
    ]
    ex = ["# Example: National guide", "National guide", "FEE", 7000]
    chk = lambda r: f'=IF(A{r}="","",IF(OR(C{r}="",NOT(ISNUMBER(D{r}))),"✖ give the charge and a number",IF(D{r}<0,"✖ the amount is negative","✔")))'
    _, checks["Guide costs"] = other_tab(
        wb, "Guide costs", cols, ex, chk, rows=60,
        enums={"Guide choice": "Driver,Chauffeur guide,National guide", "Person": "Driver,Chauffeur guide,National guide", "Charge": "FEE,ACCOMMODATION"}, money_cols=("Amount (LKR)",),
    )

    cols = [
        ("Charge", 26, RED, "The arrival-day charge exactly as it is in the system (Airport Parking, Airport Entrance, Paging Board, Welcome Garland, Flower Bouquet, Dancing Group...)."),
        ("Price (USD)", 14, BLUE, "Head Office's default price, once per arrival, in US dollars."),
    ]
    ex = ["# Example: Welcome Garland", 15]
    chk = lambda r: f'=IF(A{r}="","",IF(NOT(ISNUMBER(B{r})),"✖ the price is not a number",IF(B{r}<0,"✖ the price is negative","✔")))'
    _, checks["Arrival charges"] = other_tab(wb, "Arrival charges", cols, ex, chk, rows=60, money_cols=("Price (USD)",))

    cols = [
        ("Venue type", 12, RED, "Hotel (the default) or Restaurant. Only the Gala Dinner can be at a restaurant."),
        ("Venue", 34, RED, "The hotel or restaurant exactly as it is in the system. A hotel must be ticked as offering conferences and gala dinners in the system first."),
        ("Event", 22, RED, "Full Day Conference, Half Day Conference or Gala Dinner."),
        ("Item", 24, RED, "Package for the price of the event itself, or the name of an add-on (LED Panel, Sound system, Projector, Hard Liquor, Dancing Group, Dancing Girls, DJ...) as it is listed for that event in the system."),
        ("Charged", 20, BLUE, "Per person or Once for the event. A package is per person (the default); an add-on may be either."),
        ("Amount (USD)", 14, BLUE, "The price in US dollars."),
    ]
    ex = ["# Example: Hotel", "Riff Hikkaduwa", "Gala Dinner", "Package", "Per person", 45]
    chk = lambda r: (
        f'=IF(B{r}="","",IF(C{r}="","✖ choose the event",IF(NOT(ISNUMBER(F{r})),"✖ the amount is not a number",IF(AND(A{r}="Restaurant",C{r}<>"Gala Dinner"),"✖ only the gala dinner can be at a restaurant",'
        f'IF(AND(D{r}<>"",D{r}<>"Package",E{r}=""),"⚠ say per person or once","✔")))))'
    )
    _, checks["Special requests"] = other_tab(
        wb, "Special requests", cols, ex, chk, rows=500,
        enums={"Venue type": "Hotel,Restaurant", "Event": "Full Day Conference,Half Day Conference,Gala Dinner", "Charged": "Per person,Once for the event"}, money_cols=("Amount (USD)",),
    )

    cols = [
        ("Entrance", 26, RED, "The interchange the journey starts at, as it is in the system (Kottawa, Pinnaduwa...). Only journeys already held can be updated; add a new one under Master data > Expressways."),
        ("Exit", 26, RED, "The interchange the journey ends at."),
        ("Category 1 (LKR)", 14, BLUE, "The toll for a Category 1 vehicle (cars, vans), in rupees. Blank leaves it as it is."),
        ("Category 2 (LKR)", 14, BLUE, "The toll for a Category 2 vehicle, in rupees."),
        ("Category 3 (LKR)", 14, BLUE, "The toll for a Category 3 vehicle (large coaches), in rupees."),
    ]
    ex = ["# Example: Kottawa", "Pinnaduwa", 1100, 1700, 2200]
    chk = lambda r: f'=IF(A{r}="","",IF(COUNTA(C{r}:E{r})=0,"✖ give at least one toll",IF(COUNT(C{r}:E{r})<COUNTA(C{r}:E{r}),"✖ a toll is not a number","✔")))'
    _, checks["Expressway tolls"] = other_tab(wb, "Expressway tolls", cols, ex, chk, rows=600, money_cols=("Category 1 (LKR)", "Category 2 (LKR)", "Category 3 (LKR)"))
    return checks


def fill_other_demo(wb):
    """Invented rows for the other tabs, to look at the layout. The names do not exist in a real system."""

    def put(ws, row, values):
        for j, v in enumerate(values, start=1):
            c = ws.cell(row=row, column=j, value=v)
            c.font = body_font
            if isinstance(v, date):
                c.number_format = "yyyy-mm-dd"

    rows = {
        "Attractions": [
            ("Central", "Demo Rock Fortress", 36, 18, 3, 18, "", "", 5, "", "", ""),
            ("Hill Country", "Demo Tea Factory Tour", 12, 8, 2, 6, "", "", "", "", "", ""),
            ("Southern", "Demo Safari Park", 28, 15, 4, "", "", "", 8, 60, "", ""),
            ("Colombo", "Demo City Ride", "", "", "", "", "", "", "", "", 1500, ""),
        ],
        "Vehicles": [("Car", "Standard", 95, ""), ("Van", "Standard", 120, ""), ("Mini Coach", "Peak", 165, "")],
        "Other costs": [("Mileage rate", "", "", "", 80, ""), ("Guide accommodation", "Kandy", "Standard", "", 6000, ""), ("Miscellaneous cost", "Parking", "", "", 4, ""), ("Promotion value", "Demo Early Bird", "", "", 5, "")],
        "Guide costs": [("Driver", "Driver", "FEE", 2000), ("National guide", "National guide", "FEE", 7000), ("National guide", "Driver", "ACCOMMODATION", 2000)],
        "Arrival charges": [("Airport Parking", 5), ("Welcome Garland", 15)],
        "Special requests": [
            ("Hotel", "Demo Colombo Harbour Hotel", "Full Day Conference", "Package", "Per person", 55),
            ("Hotel", "Demo Colombo Harbour Hotel", "Full Day Conference", "LED Panel", "Once for the event", 120),
            ("Hotel", "Demo Colombo Harbour Hotel", "Gala Dinner", "Package", "Per person", 70),
            ("Restaurant", "Demo Lagoon Restaurant", "Gala Dinner", "Package", "Per person", 48),
        ],
        "Expressway tolls": [("Kottawa", "Pinnaduwa", 1100, 1700, 2200)],
    }
    for tab, values in rows.items():
        for i, v in enumerate(values, start=FIRST):
            put(wb[tab], i, v)


def main() -> None:
    demo = None
    if "--demo" in sys.argv:
        demo = Path(sys.argv[sys.argv.index("--demo") + 1])
    wb = Workbook()
    build_start(wb)
    build_hotels(wb, demo)
    build_periods(wb)
    build_rooms(wb)
    build_rates(wb)
    build_coverage(wb)
    other_checks = build_other(wb)
    assert other_checks == {k: v[0] for k, v in OTHER_CHECKS.items()}, other_checks
    for name in LONG_TABS:
        build_long(wb, name)
    notes = wb.create_sheet("Notes")
    notes["A1"] = "Anything typed here is ignored by the system."
    notes["A1"].font = body_font
    notes.sheet_properties.tabColor = "9CA3AF"
    for name in ("Hotels", "Periods", "Rooms", "Rates"):
        wb[name].sheet_properties.tabColor = BRAND
    for ws in wb.worksheets:
        ws.sheet_view.zoomScale = 100
    if demo:
        fill_demo(wb)
        fill_other_demo(wb)
        demo.parent.mkdir(parents=True, exist_ok=True)
        wb.save(demo)
        print(f"wrote {demo}")
        return
    if "--out" in sys.argv:  # one file at a path of your choosing (for example when the shipped copy is open in another program)
        out = Path(sys.argv[sys.argv.index("--out") + 1])
        out.parent.mkdir(parents=True, exist_ok=True)
        wb.save(out)
        print(f"wrote {out}")
        return
    first, *copies = OUTPUTS
    first.parent.mkdir(parents=True, exist_ok=True)
    wb.save(first)
    print(f"wrote {first}")
    for out in copies:  # the same bytes, so the two copies cannot differ
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(first, out)
        print(f"wrote {out}")


if __name__ == "__main__":
    main()
