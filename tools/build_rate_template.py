"""Build docs/Rate-Sheet-Template.xlsx: the Google Sheet layout that the hotel rate sync reads.

Upload the file to Google Drive and open it with Google Sheets ("Save as Google Sheets"), then share the sheet
(Viewer) with the service account. The column names, tab names and the "#" example rows must be kept as they are:
the sync matches columns by header text and skips any row whose first cell starts with "#".

Run:  python tools/build_rate_template.py
"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(__file__).resolve().parent.parent / "docs" / "Rate-Sheet-Template.xlsx"

FONT = "Arial"
BRAND = "C41E3A"
HEAD_FILL = PatternFill("solid", fgColor=BRAND)
EXAMPLE_FILL = PatternFill("solid", fgColor="F4F1EE")
head_font = Font(name=FONT, bold=True, color="FFFFFF", size=10)
body_font = Font(name=FONT, size=10)
example_font = Font(name=FONT, size=10, italic=True, color="666666")

# tab -> (columns with widths, example row, notes)
TABS = {
    "Contracts": (
        [("Hotel", 34), ("Contract", 34), ("Market", 14), ("Valid from", 12), ("Valid to", 12), ("Booking from", 13),
         ("Booking to", 13), ("Currency", 10), ("Tax included", 12), ("Service charge included", 20),
         ("Terms", 40), ("Status", 10), ("Checked", 9), ("Comment", 30)],
        ["# Example: Riff Hikkaduwa Design Hotel", "Travel Agent General Contract 2026/27", "", "2026-11-01", "2027-10-31", "", "",
         "USD", "yes", "yes", "Rates are net per room per night.", "ACTIVE", "", "Copied from the signed contract"],
        "One row per contract or offer. Market is blank for the general contract (or RUSSIA_CIS for that market). "
        "Tax included / Service charge included: yes or no, printed on the quotation; leave blank when the contract does not say. "
        "Status: ACTIVE (quoted from), DRAFT (not quoted yet) or ENDED.",
    ),
    "Periods": (
        [("Hotel", 34), ("Contract", 34), ("Period", 24), ("From", 12), ("To", 12), ("Checked", 9), ("Comment", 30)],
        ["# Example: Riff Hikkaduwa Design Hotel", "Travel Agent General Contract 2026/27", "1 Nov - 22 Dec 2026", "2026-11-01", "2026-12-22", "", ""],
        "The contract's own rate periods. From and To are both included. Periods of one contract must not overlap and must lie inside the contract's validity.",
    ),
    "Rooms": (
        [("Hotel", 34), ("Room", 30), ("Category", 14), ("Pricing unit", 12), ("Units", 8), ("Max guests", 11),
         ("Max adults", 11), ("Max children", 12), ("Max extra beds", 14), ("Notes", 40), ("Checked", 9), ("Comment", 30)],
        ["# Example: Riff Hikkaduwa Design Hotel", "Deluxe Ocean View", "Deluxe", "ROOM", 23, 3, 3, 2, 1, "Maximum 3 adults, or 2 adults and 1 child", "", ""],
        "Every room type that has a rate. Pricing unit: ROOM (rate per room by occupancy) or UNIT (a whole villa or chalet per night). "
        "Max extra beds: 0 means none. Extra beds are only added to Single and Double rooms.",
    ),
    "Rates": (
        [("Hotel", 34), ("Contract", 34), ("Period", 24), ("Room", 30), ("Meal plan", 11), ("Occupancy", 11), ("Amount", 12),
         ("Note", 30), ("Checked", 9), ("Comment", 30)],
        ["# Example: Riff Hikkaduwa Design Hotel", "Travel Agent General Contract 2026/27", "1 Nov - 22 Dec 2026", "Deluxe Ocean View", "BB", "DBL", 180, "", "", ""],
        "One row per rate, per night, in the contract's currency. Meal plan: RO, BB, HB, FB or AI (leave blank for UNIT rooms). "
        "Occupancy: SGL, DBL or TPL (UNIT for whole-unit rooms). Change an amount and the old rate is closed and the new one opened; "
        "a row you delete is only flagged for Head Office, never ended automatically.",
    ),
    "Supplements": (
        [("Hotel", 34), ("Contract", 34), ("Kind", 14), ("Label", 36), ("Amount", 12), ("Unit", 12), ("Compulsory", 12),
         ("Applies on", 12), ("Note", 30), ("Checked", 9), ("Comment", 30)],
        ["# Example: Riff Hikkaduwa Design Hotel", "Travel Agent General Contract 2026/27", "GALA_DINNER", "Christmas Eve dinner", 100, "PER_PERSON", "yes", "2026-12-24", "", "", ""],
        "Kind: EXTRA_BED, BABY_COT, BREAKFAST, LUNCH, DINNER, GALA_DINNER or OTHER. Unit: PER_NIGHT, PER_PERSON or PER_STAY. "
        "A compulsory supplement with an 'Applies on' date is added to every stay that includes that night.",
    ),
    "Child policy": (
        [("Hotel", 34), ("Contract", 34), ("Applies to", 15), ("Age from", 10), ("Age to", 10), ("Bed arrangement", 16),
         ("Meal plan", 11), ("Charge", 10), ("Percent", 9), ("Amount", 10), ("Note", 36), ("Checked", 9), ("Comment", 30)],
        ["# Example: Riff Hikkaduwa Design Hotel", "Travel Agent General Contract 2026/27", "ACCOMMODATION", 5, 12, "SHARING", "", "PERCENT", 50, "", "50% of the per-person rate when sharing", "", ""],
        "Age from is included, Age to is not (5 to 12 means ages 5 to 11). Applies to: ACCOMMODATION or MEALS. "
        "Bed arrangement and Meal plan can be blank (any). Charge: FREE, PERCENT (of the adult per-person rate, fill Percent) or FIXED (per child per night, fill Amount).",
    ),
    "Cancellation & stay": (
        [("Rule", 14), ("Hotel", 34), ("Contract", 34), ("Period", 22), ("Within days", 12), ("Penalty percent", 14),
         ("Penalty basis", 14), ("From", 12), ("To", 12), ("Min nights", 11), ("Note", 36), ("Checked", 9), ("Comment", 30)],
        ["# Example: CANCELLATION", "Riff Hikkaduwa Design Hotel", "Travel Agent General Contract 2026/27", "", 21, 100, "WHOLE_STAY", "", "", "", "No charge until 21 days before arrival", "", ""],
        "Rule CANCELLATION: Within days, Penalty percent and Penalty basis (WHOLE_STAY, FIRST_NIGHT...). Period is blank for the whole contract. "
        "Rule MIN_STAY: From, To and Min nights (for example peak weeks). Unused columns stay blank.",
    ),
}

ENUMS = {
    ("Contracts", "Currency"): "USD,LKR",
    ("Contracts", "Tax included"): "yes,no",
    ("Contracts", "Service charge included"): "yes,no",
    ("Contracts", "Status"): "ACTIVE,DRAFT,ENDED",
    ("Rooms", "Pricing unit"): "ROOM,UNIT",
    ("Rates", "Meal plan"): "RO,BB,HB,FB,AI",
    ("Rates", "Occupancy"): "SGL,DBL,TPL,UNIT",
    ("Supplements", "Kind"): "EXTRA_BED,BABY_COT,BREAKFAST,LUNCH,DINNER,GALA_DINNER,OTHER",
    ("Supplements", "Unit"): "PER_NIGHT,PER_PERSON,PER_STAY",
    ("Supplements", "Compulsory"): "yes,no",
    ("Child policy", "Applies to"): "ACCOMMODATION,MEALS",
    ("Child policy", "Bed arrangement"): "SHARING,EXTRA_BED",
    ("Child policy", "Meal plan"): "RO,BB,HB,FB,AI",
    ("Child policy", "Charge"): "FREE,PERCENT,FIXED",
    ("Cancellation & stay", "Rule"): "CANCELLATION,MIN_STAY",
}

DATE_COLUMNS = {"Valid from", "Valid to", "Booking from", "Booking to", "From", "To", "Applies on"}


def main() -> None:
    wb = Workbook()
    readme = wb.active
    readme.title = "Read me"
    lines = [
        ("Serene Travels hotel rate sheet", True),
        ("", False),
        ("Head Office staff fill this in from the hotels' signed contracts. The system reads it every night (and when you press Sync now) and updates the hotel rates.", False),
        ("", False),
        ("How it works", True),
        ("1. One row per fact, in the tab for that fact. The first row of each tab is the header: keep the header text, you may reorder columns.", False),
        ("2. Rows that start with # are examples or notes and are ignored. Delete the grey example row or leave it.", False),
        ("3. Hotel names must match a hotel already in the system (spelling and case do not matter). Use the same Hotel and Contract text on every tab.", False),
        ("4. New and changed rows that pass the checks are applied automatically. The Rate sync page then shows exactly what changed.", False),
        ("5. Rows with a problem are reported by tab and row number and skipped; everything else still goes in.", False),
        ("6. A rate you change is replaced (the old one is kept as history). A row you delete is only flagged for Head Office, never ended automatically.", False),
        ("7. Dates: 2026-11-01 or 01/11/2026 (day first). Amounts: plain numbers in the contract's currency. Yes/no cells: yes or no.", False),
        ("8. The Checked and Comment columns are for your own review and are ignored by the system.", False),
        ("", False),
        ("Tabs", True),
    ]
    for tab, (_cols, _ex, note) in TABS.items():
        lines.append((f"{tab}: {note}", False))
    lines += [("", False), ("Notes: use a tab called Notes for anything else. It is never read.", False)]
    for i, (text, bold) in enumerate(lines, start=1):
        c = readme.cell(row=i, column=1, value=text)
        c.font = Font(name=FONT, bold=bold, size=14 if i == 1 else 10, color=BRAND if i == 1 else "000000")
        c.alignment = Alignment(wrap_text=True, vertical="top")
    readme.column_dimensions["A"].width = 130

    for tab, (cols, example, _note) in TABS.items():
        ws = wb.create_sheet(tab)
        for j, (name, width) in enumerate(cols, start=1):
            c = ws.cell(row=1, column=j, value=name)
            c.font, c.fill = head_font, HEAD_FILL
            c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
            ws.column_dimensions[ws.cell(row=1, column=j).column_letter].width = width
            if name in DATE_COLUMNS:
                for r in range(2, 2001):
                    ws.cell(row=r, column=j).number_format = "@"  # text, so 2026-11-01 stays as typed
        for j, value in enumerate(example, start=1):
            c = ws.cell(row=2, column=j, value=value)
            c.font, c.fill = example_font, EXAMPLE_FILL
        ws.freeze_panes = "A2"
        ws.row_dimensions[1].height = 30
        names = [n for n, _ in cols]
        for (t, col_name), options in ENUMS.items():
            if t != tab:
                continue
            letter = ws.cell(row=1, column=names.index(col_name) + 1).column_letter
            dv = DataValidation(type="list", formula1=f'"{options}"', allow_blank=True, showErrorMessage=False)
            ws.add_data_validation(dv)
            dv.add(f"{letter}3:{letter}2000")

    notes = wb.create_sheet("Notes")
    notes["A1"] = "Anything typed here is ignored by the system."
    notes["A1"].font = body_font

    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
