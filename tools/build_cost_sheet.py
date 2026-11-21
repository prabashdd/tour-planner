import re
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

OUT = r"D:\Serene Travels New\docs\Serene-Travels-Cost-Sheet.xlsx"

RED = "C41E3A"          # brand red (old front end theme)
SEC = "FCEBEE"          # section fill
SUB = "F9D4DA"          # subtotal fill
YEL = "FFFF00"
FN = "Arial"

F_INT = '#,##0;\\(#,##0\\);\\-'
F_DEC1 = '#,##0.0;\\(#,##0.0\\);\\-'
F_DEC2 = '#,##0.00;\\(#,##0.00\\);\\-'
F_PCT = '0.0%;\\(0.0%\\);\\-'
F_USD2 = '\\$#,##0.00;\\(\\$#,##0.00\\);\\-'
F_USD4 = '\\$#,##0.0000;\\(\\$#,##0.0000\\);\\-'
F_TXT = '@'
FMT = {"int": F_INT, "dec1": F_DEC1, "dec2": F_DEC2, "pct": F_PCT, "usd2": F_USD2, "usd4": F_USD4, "txt": F_TXT}

BLUE = "0000FF"
BLACK = "000000"
GREEN = "008000"

ASC = ["B", "C", "D"]   # Low / Expected / High on Assumptions, vendor and AWS sheets
CC = ["C", "D", "E"]    # Low / Expected / High on the Cost sheet

wb = Workbook()
cost = wb.active
cost.title = "Cost sheet"
asm = wb.create_sheet("Assumptions")
ven = wb.create_sheet("Vendor prices (USD)")
aws = wb.create_sheet("AWS comparison")
neo = wb.create_sheet("Neon options")
notes = wb.create_sheet("Notes and sources")
VEN = "'Vendor prices (USD)'"
AWSN = "'AWS comparison'"


def font(bold=False, color=BLACK, size=10):
    return Font(name=FN, bold=bold, color=color, size=size)


def fill(hexcolor):
    return PatternFill("solid", start_color=hexcolor, end_color=hexcolor)


def header(ws, row, labels):
    for i, lab in enumerate(labels, start=1):
        c = ws.cell(row, i, lab)
        c.font = Font(name=FN, bold=True, color="FFFFFF", size=10)
        c.fill = fill(RED)
        c.alignment = Alignment(horizontal="center" if i > 1 else "left", vertical="center", wrap_text=True)


def section(ws, row, text, ncols):
    for i in range(1, ncols + 1):
        ws.cell(row, i).fill = fill(SEC)
    c = ws.cell(row, 1, text)
    c.font = font(True)


def title(ws, text, sub):
    ws["A1"] = text
    ws["A1"].font = Font(name=FN, bold=True, size=16)
    ws["A2"] = sub
    ws["A2"].font = font()


# ----------------------------------------------------------------------------------------------
# Assumptions (volumes and choices). Each entry: key, label, low, expected, high, unit, note, key?, fmt
# A value starting with "=" is a formula; [s:key] = same sheet, same column; [p:key] = vendor price.
# ----------------------------------------------------------------------------------------------
A_ROWS = [
    ("sec", "1. Users and traffic"),
    ("reg_agents", "Registered agents", 1000, None, None, "agents", "Given: 1,000 registered agents, 50 to 100 online at once (AWS hosting plan, 9 Nov 2026).", False, "int"),
    ("active_share", "Share of agents active on a working day", 0.2, 0.3, 0.4, "%", "ASSUMPTION - not every agent signs in every day. Replace with real login data after UAT.", True, "pct"),
    ("working_days", "Working days per month", 22, None, None, "days", "Agents work office days; weekends are light.", False, "int"),
    ("req_agent", "Requests per active agent per day", 100, 150, 250, "requests", "ASSUMPTION - page loads, server actions and live-cost recalculation while building a quotation.", True, "int"),
    ("requests", "Requests per month", "=[s:reg_agents]*[s:active_share]*[s:working_days]*[s:req_agent]", None, None, "requests", "Agents x share active x working days x requests per day.", False, "int"),
    ("active_agents", "Average active agents per working day", "=[s:reg_agents]*[s:active_share]", None, None, "agents", "Registered agents x share active.", False, "int"),
    ("cpu_ms", "CPU time per request", 40, 60, 100, "ms", "ASSUMPTION - pricing is plain arithmetic; most elapsed time is waiting for the database (not billed as CPU).", True, "int"),
    ("wall_ms", "Elapsed time per request", 150, 200, 350, "ms", "ASSUMPTION - includes the database round trip. Memory is billed for this time.", True, "int"),
    ("mem_gb", "Function memory", 2, None, None, "GB", "Vercel Pro default is 2 GB and 1 vCPU (Vercel docs).", False, "dec1"),
    ("mb_agent", "Data sent to the browser per active agent per day", 5, 8, 15, "MB", "ASSUMPTION - app shell, scripts, images; cached files are not re-sent.", True, "dec1"),
    ("transfer_gb", "Data transfer per month", "=[s:reg_agents]*[s:active_share]*[s:working_days]*[s:mb_agent]/1024", None, None, "GB", "Agents x share x days x MB / 1024.", False, "dec1"),
    ("sec", "2. Quotations, documents and email"),
    ("quotes", "Quotations created per month", 1000, 1500, 3000, "quotations", "ASSUMPTION - drives the cost-per-quotation figure only.", True, "int"),
    ("bookings", "Bookings confirmed per month", 200, 400, 800, "bookings", "ASSUMPTION - each booking produces a voucher and an invoice.", True, "int"),
    ("pdf_per_booking", "PDFs per booking (voucher + invoice)", 2, None, None, "PDFs", "FR-12: voucher and invoice are generated on confirmation; revised versions add more.", False, "int"),
    ("pdfs", "PDFs per month", "=[s:bookings]*[s:pdf_per_booking]", None, None, "PDFs", "Bookings x PDFs per booking.", False, "int"),
    ("pdf_kb", "Size of one PDF", 100, 150, 200, "KB", "ASSUMPTION - text and a small logo.", True, "int"),
    ("pdf_cpu_s", "CPU time to render one PDF", 1, 2, 3, "seconds", "ASSUMPTION - server-side rendering.", True, "dec1"),
    ("sync_cpu_s", "CPU time for the nightly rate sync and cron jobs", 600, 1800, 6000, "seconds / month", "ASSUMPTION - Google Sheet read, validate, diff, apply; both environments; mostly waiting on I/O.", True, "int"),
    ("emails", "Emails per month", 1500, 2500, 6000, "emails", "ASSUMPTION - Agent notified at Finalized, password resets, approvals (FR-13).", True, "int"),
    ("emails_day", "Average emails per day", "=[s:emails]/30", None, None, "emails / day", "Emails per month / 30. Busy days will be above the average.", False, "int"),
    ("sec", "3. Database and files"),
    ("neon_prod_cuh", "Neon PROD compute", 100, 200, 365, "CU-hours / month", "ASSUMPTION - Low: scale-to-zero, light use. Expected: 0.25 to 1 unit autoscaling in office hours. High: 0.5 unit always on (365 hours).", True, "int"),
    ("neon_uat_cuh", "Neon UAT compute", 20, 40, 80, "CU-hours / month", "ASSUMPTION - UAT is used a few hours a day and scales to zero.", True, "int"),
    ("uat_free", "Run UAT on Neon's free plan? (1 = yes, 0 = no)", 1, 0, 0, "switch", "Free plan: about 100 CU-hours and 1 GB, 6-hour restore window (verify). Expected assumes Launch so UAT has a 7-day restore window.", True, "int"),
    ("db_prod_gb", "PROD database size", 1, 2, 5, "GB", "Master data is about 20 MB today; quotations are text and numbers.", True, "dec1"),
    ("hist_prod_gb", "PROD change history kept for point-in-time restore", 0.5, 1, 3, "GB", "ASSUMPTION - Neon bills the change history inside the restore window (up to 7 days on Launch).", True, "dec1"),
    ("db_uat_gb", "UAT database size", 0.3, 0.5, 1, "GB", "A copy of the migrated master data plus test quotations.", True, "dec2"),
    ("hist_uat_gb", "UAT change history", 0.1, 0.2, 0.5, "GB", "ASSUMPTION.", True, "dec2"),
    ("blob_gb", "Files in Vercel Blob after a year (PDFs + database dumps)", "=[s:pdfs]*[s:pdf_kb]*12/1048576+30*[s:db_prod_gb]*0.3", None, None, "GB", "PDFs kept 12 months + 30 nightly dumps compressed to about 30% of the database.", False, "dec1"),
    ("blob_adv_ops", "Blob uploads per month", "=[s:pdfs]+60", None, None, "operations", "One per PDF plus nightly dumps for both environments.", False, "int"),
    ("blob_reads", "Blob reads per month", "=[s:pdfs]*3", None, None, "operations", "ASSUMPTION - each PDF opened about 3 times.", False, "int"),
    ("blob_transfer_gb", "Blob data transfer per month", "=[s:blob_reads]*[s:pdf_kb]/1048576", None, None, "GB", "Reads x PDF size.", False, "dec2"),
    ("sec", "4. Vercel team"),
    ("seats", "Vercel seats that deploy from the dashboard", 1, 1, 2, "seats", "Deploys can run from GitHub Actions with one token, so developers who only push to GitHub need no seat. High assumes a second seat.", True, "int"),
    ("env_packs", "Extra custom-environment packs (5 environments each)", 0, None, None, "packs", "Pro includes one custom environment, which is UAT. A third environment costs a pack.", False, "int"),
    ("budget", "Vercel on-demand spend budget you plan to set", 50, None, None, "USD / month", "Spend Management: team budget with auto-pause. Used only for the check at the bottom of the Cost sheet.", True, "usd2"),
    ("sec", "5. Other costs, currency and safety"),
    ("other_monthly", "Other tools not listed (error tracking, log storage)", 0, 0, 10, "USD / month", "ASSUMPTION - free tiers exist; High allows a small paid plan.", True, "usd2"),
    ("domain_yr", "Domain name per year", 12, None, None, "USD / year", "ASSUMPTION - about $12 to 15 for a .com. A .lk is priced by the Sri Lankan registry.", True, "usd2"),
    ("fx", "Exchange rate", 333, None, None, "LKR per USD", "The rate used in the House of Oud cost sheet. Vendors bill in US dollars: update this when the rate moves.", True, "int"),
    ("contingency", "Contingency added to the monthly total", 0.10, None, None, "%", "Covers price changes, a busy month and costs not listed. Set to 0 to remove.", False, "pct"),
]

AR = {}
r = 5
for e in A_ROWS:
    if e[0] == "sec":
        r += 1
        continue
    AR[e[0]] = r
    r += 1

# vendor prices ----------------------------------------------------------------------------------
V_ROWS = [
    ("sec", "Vercel (Pro plan)"),
    ("pro_fee", "Pro platform fee, includes one deploying seat", 20, None, None, "USD / month", "vercel.com/docs/plans/pro-plan: $20 platform fee with $20 included usage credit.", "usd2"),
    ("seat_fee", "Each additional deploying seat", 20, None, None, "USD / month", "vercel.com/pricing: developer seat $20; viewer seats are unlimited.", "usd2"),
    ("usage_credit", "Included monthly usage credit", 20, None, None, "USD / month", "vercel.com/docs/plans/pro-plan. The docs disagree on whether Pro has per-meter allowances as well; this sheet assumes only the credit.", "usd2"),
    ("cpu_rate", "Fluid Active CPU", 0.128, 0.160, 0.180, "USD / hour", "Low: US East list price. Expected: Singapore (sin1) listing. High: allowance for a regional uplift. VERIFY on vercel.com/docs/pricing/regional-pricing/sin1.", "usd4"),
    ("mem_rate", "Fluid provisioned memory", 0.0106, 0.0120, 0.0140, "USD / GB-hour", "Low: US East list price. Regional rates are higher; Singapore's figure was not read. VERIFY.", "usd4"),
    ("inv_rate", "Function invocations over the allowance", 0.60, None, None, "USD / million", "vercel.com/pricing: from $0.60 per million.", "usd2"),
    ("inv_included", "Invocations included", 1, 1, 0, "million / month", "Pricing page says 1 million included; one docs page says none on Pro. High assumes none.", "dec1"),
    ("transfer_included", "Fast Data Transfer included on Pro", 1024, None, None, "GB / month", "vercel.com/docs/limits: 1 TB on Pro.", "int"),
    ("transfer_rate", "Data transfer over the allowance", 0.15, 0.16, 0.20, "USD / GB", "NOT CONFIRMED for Singapore. Irrelevant at this size (usage is far below 1 TB). VERIFY.", "usd2"),
    ("env_pack_fee", "Extra custom environments (pack of five)", 50, None, None, "USD / month", "vercel.com/docs/deployments/environments: Pro includes 1; additional packs $50 per five.", "usd2"),
    ("sec", "Neon Postgres (Launch plan, Singapore)"),
    ("cu_hour", "Compute", 0.106, None, None, "USD / CU-hour", "neon.com/pricing (docs updated Nov 2026): Launch $0.106; Scale $0.222. One older source says $0.14.", "usd4"),
    ("neon_storage", "Storage", 0.35, None, None, "USD / GB-month", "neon.com/pricing.", "usd2"),
    ("neon_history", "Change history (point-in-time restore)", 0.20, None, None, "USD / GB-month", "neon.com/docs/introduction/plans: history window up to 7 days on Launch, billed at $0.20.", "usd2"),
    ("free_cu", "Free plan: compute included per project", 100, None, None, "CU-hours / month", "neon.com/docs/introduction/plans. VERIFY.", "int"),
    ("free_storage", "Free plan: storage per project", 1, None, None, "GB", "neon.com/docs/introduction/plans.", "dec1"),
    ("sec", "Vercel Blob"),
    ("blob_storage", "Storage", 0.023, None, None, "USD / GB-month", "vercel.com/docs/vercel-blob/usage-and-pricing.", "usd4"),
    ("blob_adv", "Advanced operations (uploads)", 5.00, None, None, "USD / million", "Same page.", "usd2"),
    ("blob_simple", "Simple operations (reads)", 0.40, None, None, "USD / million", "Same page.", "usd2"),
    ("blob_transfer", "Data transfer over the allowance", 0.05, None, None, "USD / GB", "Same page; starts at $0.05 per GB.", "usd2"),
    ("blob_transfer_incl", "Data transfer included on Pro", 10, None, None, "GB / month", "Same page.", "int"),
    ("sec", "Resend (email)"),
    ("free_emails", "Free plan: emails per month", 3000, None, None, "emails", "resend.com/pricing. VERIFY.", "int"),
    ("free_daily", "Free plan: emails per day", 100, None, None, "emails", "Third-party 2026 pricing guides; VERIFY on resend.com/pricing.", "int"),
    ("resend_pro", "Pro plan", 20, None, None, "USD / month", "resend.com/pricing: Pro $20 for 50,000 emails.", "usd2"),
    ("resend_incl", "Pro plan: emails included", 50000, None, None, "emails", "resend.com/pricing.", "int"),
    ("resend_over", "Pro plan: overage", 0.90, None, None, "USD / 1,000 emails", "Third-party guides; VERIFY.", "usd2"),
]
PR = {}
r = 5
for e in V_ROWS:
    if e[0] == "sec":
        r += 1
        continue
    PR[e[0]] = r
    r += 1


def tok(t, i, own=None, rowmap=None):
    """Resolve [a:key] [p:key] [s:key] [r:key] [sum:k1:k2] tokens for scenario i (0,1,2)."""
    def rep(m):
        kind, rest = m.group(1), m.group(2)
        if kind == "a":
            return f"Assumptions!{ASC[i]}${AR[rest]}"
        if kind == "p":
            return f"{VEN}!{ASC[i]}${PR[rest]}"
        if kind == "s":
            return f"{ASC[i]}{AR[rest]}"
        if kind == "r":
            return f"{CC[i]}{rowmap[rest]}"
        if kind == "sum":
            k1, k2 = rest.split(":")
            return f"SUM({CC[i]}{rowmap[k1]}:{CC[i]}{rowmap[k2]})"
        raise KeyError(kind)
    return re.sub(r"\[(a|p|s|r|sum):([a-z0-9_:]+)\]", rep, t)


# ---- Assumptions sheet ------------------------------------------------------------------------
title(asm, "Serene Travels - cost assumptions",
      "Blue = typed-in input. Black = formula. Yellow fill = key assumption to replace with your own figure. Change inputs in column C (Expected); Low and High follow it unless typed over.")
header(asm, 4, ["Assumption", "Low", "Expected", "High", "Unit", "Source / note"])
r = 5
for e in A_ROWS:
    if e[0] == "sec":
        section(asm, r, e[1], 6)
        r += 1
        continue
    key, label, lo, ex, hi, unit, note, keyflag, fmt = e
    asm.cell(r, 1, label).font = font()
    is_formula = isinstance(lo, str) and lo.startswith("=")
    for i in range(3):
        c = asm.cell(r, 2 + i)
        if is_formula:
            c.value = tok(lo, i)
            c.font = font()
        else:
            val = (lo, ex, hi)[i]
            if i == 1:
                c.value = ex if ex is not None else lo
                c.font = font(color=BLUE)
            else:
                if val is None:
                    c.value = f"=$C{r}"
                    c.font = font()
                else:
                    c.value = val
                    c.font = font(color=BLUE)
        c.number_format = FMT[fmt]
        if keyflag:
            c.fill = fill(YEL)
    asm.cell(r, 5, unit).font = font()
    n = asm.cell(r, 6, note)
    n.font = font()
    n.alignment = Alignment(wrap_text=True, vertical="top")
    r += 1
asm.freeze_panes = "B5"
asm.column_dimensions["A"].width = 58
for col in "BCD":
    asm.column_dimensions[col].width = 14
asm.column_dimensions["E"].width = 20
asm.column_dimensions["F"].width = 90

# ---- Vendor price sheet -------------------------------------------------------------------------
title(ven, "Vendor prices (US dollars)",
      "Unit prices as found on the vendors' public pages on 2026-11-21. Where sources disagree, Low and High show the spread. Every figure marked VERIFY must be checked before the sheet is used for a quote.")
header(ven, 4, ["Price", "Low", "Expected", "High", "Unit", "Source / note"])
r = 5
for e in V_ROWS:
    if e[0] == "sec":
        section(ven, r, e[1], 6)
        r += 1
        continue
    key, label, lo, ex, hi, unit, note, fmt = e
    ven.cell(r, 1, label).font = font()
    for i in range(3):
        c = ven.cell(r, 2 + i)
        val = (lo, ex, hi)[i]
        if i == 1:
            c.value = ex if ex is not None else lo
            c.font = font(color=BLUE)
        elif val is None:
            c.value = f"=$C{r}"
            c.font = font()
        else:
            c.value = val
            c.font = font(color=BLUE)
        c.number_format = FMT[fmt]
    ven.cell(r, 5, unit).font = font()
    n = ven.cell(r, 6, note)
    n.font = font()
    n.alignment = Alignment(wrap_text=True, vertical="top")
    r += 1
ven.freeze_panes = "B5"
ven.column_dimensions["A"].width = 48
for col in "BCD":
    ven.column_dimensions[col].width = 14
ven.column_dimensions["E"].width = 22
ven.column_dimensions["F"].width = 100

# ---- AWS comparison (sections 1 and 2 now; section 3 after the Cost sheet exists) ---------------
title(aws, "AWS comparison (US dollars per month, UAT + PROD)",
      "'List low' and 'List high' are typed in; Low and High copy them and Expected is the average. Section 3 pulls the Vercel + Neon total from the Cost sheet. No contingency on either side.")
header(aws, 4, ["Line", "Low", "Expected", "High", "Note", "List low", "List high"])
for col, w in zip("ABCDEFG", [58, 14, 14, 14, 90, 12, 12]):
    aws.column_dimensions[col].width = w


def aws_line(row, label, note, lo, hi):
    aws.cell(row, 1, label).font = font()
    aws.cell(row, 2, f"=F{row}")
    aws.cell(row, 3, f"=AVERAGE(B{row},D{row})")
    aws.cell(row, 4, f"=G{row}")
    for col in (2, 3, 4):
        aws.cell(row, col).number_format = F_USD2
        aws.cell(row, col).font = font()
    aws.cell(row, 5, note).font = font()
    aws.cell(row, 6, lo).font = font(color=BLUE)
    aws.cell(row, 7, hi).font = font(color=BLUE)
    aws.cell(row, 6).number_format = F_USD2
    aws.cell(row, 7).number_format = F_USD2


def aws_total(row, label, fb, fc, fd, note=""):
    for col in range(1, 5):
        aws.cell(row, col).fill = fill(SUB)
    aws.cell(row, 1, label).font = font(True)
    for col, f_ in zip((2, 3, 4), (fb, fc, fd)):
        c = aws.cell(row, col, f_)
        c.font = font(True)
        c.number_format = F_USD2
    aws.cell(row, 5, note).font = font()


section(aws, 5, "1. AWS as planned: Java microservices + Keycloak (Serene_Travels_AWS_Hosting_Plan.pdf, 9 Nov 2026)", 7)
aws_line(6, "UAT: one t4g.large server (stopped nights and weekends to always on)", "PDF: $31 if stopped outside office hours, $68 always on.", 31, 68)
aws_line(7, "PROD: t4g.large server + RDS db.t4g.small + the rest", "PDF: $106.", 106, 106)
aws_total(8, "Total: AWS as planned", "=SUM(B6:B7)", "=SUM(C6:C7)", "=SUM(D6:D7)", "PDF totals: about $137 to $174.")

section(aws, 9, "2. AWS running this modulith (my estimate, not from a vendor page): one small server per environment", 7)
aws_line(10, "PROD server: t4g.small (2 GB), on demand", "ESTIMATE: half the t4g.medium range in the House of Oud costing ($16.40 to $25.00). A Node app plus Postgres fits in 2 GB.", 8.2, 12.5)
aws_line(11, "PROD disk, 30 GB gp3, encrypted", "From the Oud costing, scaled down.", 2.5, 3)
aws_line(12, "PROD snapshots (daily, keep 7)", "Oud costing.", 1, 2)
aws_line(13, "PROD public IPv4 address", "$0.005 per hour.", 3.65, 3.65)
aws_line(14, "PROD S3, CloudFront, Route 53", "Oud costing: S3 $1 to 2, Route 53 $1, CloudFront free tier.", 2, 3)
aws_line(15, "PROD SES email and CloudWatch alarms", "Oud costing: SES $0.15 to 1, CloudWatch $1 to 2.", 1.15, 3)
aws.cell(16, 1, "UAT share of hours the server is running").font = font()
for col, v in zip((2, 3, 4), (0.33, 0.33, 1)):
    c = aws.cell(16, col, v)
    c.font = font(color=BLUE)
    c.number_format = F_PCT
    c.fill = fill(YEL)
aws.cell(16, 5, "ASSUMPTION - about one third if stopped nights and weekends (as in the AWS plan); High = always on.").font = font()
aws.cell(17, 1, "UAT server (PROD server x share of hours)").font = font()
aws.cell(18, 1, "UAT disk, snapshots and IPv4 (always billed)").font = font()
for col in (2, 3, 4):
    L = get_column_letter(col)
    aws.cell(17, col, f"={L}10*{L}16")
    aws.cell(18, col, f"={L}11+{L}12+{L}13")
    for rr in (17, 18):
        aws.cell(rr, col).number_format = F_USD2
        aws.cell(rr, col).font = font()
aws.cell(17, 5, "A stopped server costs only its disk and address.").font = font()
aws.cell(18, 5, "Same as PROD.").font = font()
aws_line(19, "UAT S3, DNS, email and alarms", "ESTIMATE.", 0.5, 1)
aws.cell(20, 1, "Use RDS for the PROD database? (1 = yes, 0 = no)").font = font()
for col, v in zip((2, 3, 4), (0, 0, 1)):
    c = aws.cell(20, col, v)
    c.font = font(color=BLUE)
    c.fill = fill(YEL)
    c.number_format = F_INT
aws.cell(20, 5, "ASSUMPTION - Low and Expected keep Postgres on the server (own backups); High uses RDS.").font = font()
aws.cell(21, 1, "PROD managed database: RDS db.t4g.small + 30 GB").font = font()
aws.cell(21, 2, "=F21*B20")
aws.cell(21, 3, "=AVERAGE(F21,G21)*C20")
aws.cell(21, 4, "=G21*D20")
for col in (2, 3, 4):
    aws.cell(21, col).number_format = F_USD2
    aws.cell(21, col).font = font()
aws.cell(21, 5, "AWS plan PDF: $34 a month in production.").font = font()
aws.cell(21, 6, 34).font = font(color=BLUE)
aws.cell(21, 7, 34).font = font(color=BLUE)
aws.cell(21, 6).number_format = F_USD2
aws.cell(21, 7).number_format = F_USD2
aws_total(22, "Total: AWS running the modulith", "=SUM(B10:B15)+SUM(B17:B19)+B21", "=SUM(C10:C15)+SUM(C17:C19)+C21",
          "=SUM(D10:D15)+SUM(D17:D19)+D21", "Excludes patching, failover and your time.")
section(aws, 24, "3. Compared with Vercel + Neon (Cost sheet, before contingency)", 7)
aws.freeze_panes = "B5"

# ---- Cost sheet ---------------------------------------------------------------------------------
# key, label, how, template, fmt, kind
C_ROWS = [
    ("sec", "Volumes (for reference)"),
    ("vol_req", "Requests per month", "Assumptions", "=[a:requests]", "int", "line"),
    ("vol_agents", "Average active agents per working day", "Assumptions", "=[a:active_agents]", "int", "line"),
    ("vol_quotes", "Quotations created per month", "Assumptions", "=[a:quotes]", "int", "line"),
    ("vol_book", "Bookings confirmed per month", "Assumptions", "=[a:bookings]", "int", "line"),
    ("vol_pdf", "PDFs generated per month", "Bookings x 2", "=[a:pdfs]", "int", "line"),
    ("vol_mail", "Emails per month", "Assumptions", "=[a:emails]", "int", "line"),
    ("sec", "A. Vercel Pro: hosting for both environments"),
    ("a_fee", "Pro platform fee (1 deploying seat)", "Fixed", "=[p:pro_fee]", "usd2", "line"),
    ("a_seats", "Additional deploying seats", "(Seats - 1) x seat fee", "=MAX(0,[a:seats]-1)*[p:seat_fee]", "usd2", "line"),
    ("a_env", "Extra custom environments", "Packs x $50 (UAT is included)", "=[a:env_packs]*[p:env_pack_fee]", "usd2", "line"),
    ("a_cpu", "Usage: Active CPU", "CPU hours x rate (requests, PDFs, sync)", "=(([a:requests]*[a:cpu_ms]/1000+[a:pdfs]*[a:pdf_cpu_s]+[a:sync_cpu_s])/3600)*[p:cpu_rate]", "usd2", "line"),
    ("a_mem", "Usage: provisioned memory", "GB-hours x rate (ignores sharing between requests, so a little high)", "=(([a:requests]*[a:wall_ms]/1000+[a:pdfs]*[a:pdf_cpu_s]+[a:sync_cpu_s])/3600)*[a:mem_gb]*[p:mem_rate]", "usd2", "line"),
    ("a_inv", "Usage: function invocations", "Millions over the allowance x $0.60", "=MAX(0,[a:requests]/1000000-[p:inv_included])*[p:inv_rate]", "usd2", "line"),
    ("a_xfer", "Usage: data transfer", "GB over 1 TB x rate", "=MAX(0,[a:transfer_gb]-[p:transfer_included])*[p:transfer_rate]", "usd2", "line"),
    ("a_credit", "Less: included usage credit", "Smaller of usage and the $20 credit", "=-MIN([r:a_cpu]+[r:a_mem]+[r:a_inv]+[r:a_xfer],[p:usage_credit])", "usd2", "line"),
    ("a_sub", "Subtotal A: Vercel", "", "=[sum:a_fee:a_credit]", "usd2", "sub"),
    ("sec", "B. Neon Postgres: UAT and PROD databases"),
    ("b_prod_c", "PROD compute", "CU-hours x $0.106", "=[a:neon_prod_cuh]*[p:cu_hour]", "usd2", "line"),
    ("b_prod_s", "PROD storage", "GB x $0.35", "=[a:db_prod_gb]*[p:neon_storage]", "usd2", "line"),
    ("b_prod_h", "PROD change history (restore window)", "GB x $0.20", "=[a:hist_prod_gb]*[p:neon_history]", "usd2", "line"),
    ("b_uat_c", "UAT compute", "0 if UAT is on the free plan", "=IF([a:uat_free]=1,0,[a:neon_uat_cuh]*[p:cu_hour])", "usd2", "line"),
    ("b_uat_s", "UAT storage and change history", "0 if UAT is on the free plan", "=IF([a:uat_free]=1,0,[a:db_uat_gb]*[p:neon_storage]+[a:hist_uat_gb]*[p:neon_history])", "usd2", "line"),
    ("b_sub", "Subtotal B: Neon", "", "=[sum:b_prod_c:b_uat_s]", "usd2", "sub"),
    ("sec", "C. Vercel Blob: PDFs, uploads and database dumps"),
    ("c_stor", "Storage", "GB x $0.023", "=[a:blob_gb]*[p:blob_storage]", "usd2", "line"),
    ("c_ops", "Operations", "Uploads and reads, per million", "=[a:blob_adv_ops]/1000000*[p:blob_adv]+[a:blob_reads]/1000000*[p:blob_simple]", "usd2", "line"),
    ("c_xfer", "Data transfer", "GB over 10 GB x $0.05", "=MAX(0,[a:blob_transfer_gb]-[p:blob_transfer_incl])*[p:blob_transfer]", "usd2", "line"),
    ("c_sub", "Subtotal C: Blob", "", "=[sum:c_stor:c_xfer]", "usd2", "sub"),
    ("sec", "D. Email: Resend"),
    ("d_plan", "Plan fee", "Pro only when over the free limits", "=IF(OR([a:emails]>[p:free_emails],[a:emails_day]>[p:free_daily]),[p:resend_pro],0)", "usd2", "line"),
    ("d_over", "Overage above the Pro allowance", "Per 1,000 extra emails", "=IF([r:d_plan]=0,0,MAX(0,[a:emails]-[p:resend_incl])/1000*[p:resend_over])", "usd2", "line"),
    ("d_sub", "Subtotal D: email", "", "=[sum:d_plan:d_over]", "usd2", "sub"),
    ("sec", "E. Domain and other"),
    ("e_dom", "Domain name, per month", "Yearly price / 12", "=[a:domain_yr]/12", "usd2", "line"),
    ("e_other", "Other tools (error tracking, logs)", "Assumptions", "=[a:other_monthly]", "usd2", "line"),
    ("e_sub", "Subtotal E: domain and other", "", "=[sum:e_dom:e_other]", "usd2", "sub"),
    ("sec", "Totals (US dollars)"),
    ("t_before", "Total before contingency", "A + B + C + D + E", "=[r:a_sub]+[r:b_sub]+[r:c_sub]+[r:d_sub]+[r:e_sub]", "usd2", "bold"),
    ("t_cont", "Contingency", "Rate on 'Assumptions' x the total", "=[r:t_before]*[a:contingency]", "usd2", "line"),
    ("t_usd", "TOTAL PER MONTH (USD), UAT + PROD", "", "=[r:t_before]+[r:t_cont]", "usd2", "sub"),
    ("t_lkr", "Total per month (LKR)", "At the exchange rate on 'Assumptions'", "=[r:t_usd]*[a:fx]", "int", "line"),
    ("t_year_usd", "TOTAL PER YEAR (USD)", "Monthly x 12", "=[r:t_usd]*12", "usd2", "sub"),
    ("t_year_lkr", "Total per year (LKR)", "Monthly x 12", "=[r:t_lkr]*12", "int", "line"),
    ("sec", "What it means"),
    ("m_quote", "Cost per quotation (USD)", "Total / quotations", "=IF([r:vol_quotes]=0,0,[r:t_usd]/[r:vol_quotes])", "usd2", "line"),
    ("m_book", "Cost per confirmed booking (USD)", "Total / bookings", "=IF([r:vol_book]=0,0,[r:t_usd]/[r:vol_book])", "usd2", "line"),
    ("m_agent", "Cost per registered agent (USD)", "Total / registered agents", "=IF([a:reg_agents]=0,0,[r:t_usd]/[a:reg_agents])", "usd2", "line"),
    ("s_a", "Share of the bill: Vercel", "", "=IF([r:t_before]=0,0,[r:a_sub]/[r:t_before])", "pct", "line"),
    ("s_b", "Share of the bill: Neon", "", "=IF([r:t_before]=0,0,[r:b_sub]/[r:t_before])", "pct", "line"),
    ("s_c", "Share of the bill: Blob", "", "=IF([r:t_before]=0,0,[r:c_sub]/[r:t_before])", "pct", "line"),
    ("s_d", "Share of the bill: email", "", "=IF([r:t_before]=0,0,[r:d_sub]/[r:t_before])", "pct", "line"),
    ("s_e", "Share of the bill: domain and other", "", "=IF([r:t_before]=0,0,[r:e_sub]/[r:t_before])", "pct", "line"),
    ("sec", "Compared with AWS (before contingency, USD per month)"),
    ("x_plan", "AWS as planned (Java microservices + Keycloak)", "Sheet 'AWS comparison'", "AWSPLAN", "usd2", "line"),
    ("x_mod", "AWS running this modulith (own estimate)", "Sheet 'AWS comparison'", "AWSMOD", "usd2", "line"),
    ("x_save_plan", "Saving against AWS as planned", "AWS as planned - Vercel total", "=[r:x_plan]-[r:t_before]", "usd2", "line"),
    ("x_pct_plan", "Saving against AWS as planned, as a share", "Saving / AWS as planned", "=IF([r:x_plan]=0,0,[r:x_save_plan]/[r:x_plan])", "pct", "line"),
    ("x_save_mod", "Saving against AWS running the modulith (negative = dearer)", "AWS modulith - Vercel total", "=[r:x_mod]-[r:t_before]", "usd2", "line"),
    ("sec", "Checks"),
    ("k_vercel", "Vercel usage against the included $20 credit", "Warns when usage goes beyond the credit", '=IF([r:a_cpu]+[r:a_mem]+[r:a_inv]+[r:a_xfer]>[p:usage_credit],"ABOVE CREDIT","inside the credit")', "txt", "check"),
    ("k_budget", "Usage above the credit against your spend budget", "Budget set on 'Assumptions'", '=IF(MAX(0,[r:a_cpu]+[r:a_mem]+[r:a_inv]+[r:a_xfer]-[p:usage_credit])>[a:budget],"OVER BUDGET","within budget")', "txt", "check"),
    ("k_resend", "Email against Resend's free limits", "Month and day limits", '=IF(OR([a:emails]>[p:free_emails],[a:emails_day]>[p:free_daily]),"OVER FREE LIMIT: Pro needed","within free limit")', "txt", "check"),
    ("k_neon", "UAT database against Neon's free plan", "Compute and storage limits", '=IF(AND([a:neon_uat_cuh]<=[p:free_cu],[a:db_uat_gb]<=[p:free_storage]),"UAT fits the free plan","UAT needs the Launch plan")', "txt", "check"),
]

CR = {}
r = 5
for e in C_ROWS:
    if e[0] == "sec":
        r += 1
        continue
    CR[e[0]] = r
    r += 1

title(cost, "Serene Travels - monthly hosting cost sheet",
      "US dollars per month for UAT + PROD on Vercel + Neon, for 1,000 registered agents (50 to 100 online). Low / Expected / High scenarios follow the inputs on 'Assumptions' and 'Vendor prices (USD)'.")
header(cost, 4, ["Item", "How it is worked out", "Low", "Expected", "High"])
r = 5
for e in C_ROWS:
    if e[0] == "sec":
        section(cost, r, e[1], 5)
        r += 1
        continue
    key, label, how, tmpl, fmt, kind = e
    cost.cell(r, 1, label).font = font(kind in ("sub", "bold"))
    cost.cell(r, 2, how).font = font()
    for i in range(3):
        if tmpl == "AWSPLAN":
            f_ = f"={AWSN}!{ASC[i]}8"
        elif tmpl == "AWSMOD":
            f_ = f"={AWSN}!{ASC[i]}22"
        else:
            f_ = tok(tmpl, i, rowmap=CR)
        c = cost.cell(r, 3 + i, f_)
        c.number_format = FMT[fmt]
        c.font = font(kind in ("sub", "bold", "check"), color=(GREEN if tmpl in ("AWSPLAN", "AWSMOD") else BLACK))
        if kind == "check":
            c.alignment = Alignment(horizontal="center", wrap_text=True)
    if kind == "sub":
        for col in range(1, 6):
            cost.cell(r, col).fill = fill(SUB)
    r += 1
cost.freeze_panes = "C5"
cost.column_dimensions["A"].width = 56
cost.column_dimensions["B"].width = 52
for col in "CDE":
    cost.column_dimensions[col].width = 18
last = r
cost.cell(last + 1, 1, "If a check says ABOVE CREDIT, OVER BUDGET or OVER FREE LIMIT, change the plan or the assumption: see sheet 'Neon options' for the database and the Notes sheet for the rest.").font = font()

# AWS section 3 (needs Cost sheet rows)
def aws_cmp(row, label, f_by_col, fmt, note="", bold=False):
    aws.cell(row, 1, label).font = font(bold)
    for i, col in enumerate((2, 3, 4)):
        c = aws.cell(row, col, f_by_col(i))
        c.number_format = fmt
        c.font = font(bold, color=GREEN if "Cost sheet" in f_by_col(i) else BLACK)
    aws.cell(row, 5, note).font = font()


aws_cmp(25, "Vercel + Neon total (before contingency)", lambda i: f"='Cost sheet'!{CC[i]}{CR['t_before']}", F_USD2, "From the Cost sheet.", True)
aws_cmp(26, "Vercel cheaper than AWS as planned by (USD per month)", lambda i: f"={ASC[i]}8-{ASC[i]}25", F_USD2)
aws_cmp(27, "... as a share of the AWS cost", lambda i: f"=IF({ASC[i]}8=0,0,{ASC[i]}26/{ASC[i]}8)", F_PCT)
aws_cmp(28, "Vercel cheaper than AWS running the modulith by (negative = dearer)", lambda i: f"={ASC[i]}22-{ASC[i]}25", F_USD2)
aws_cmp(29, "... as a share of the AWS cost", lambda i: f"=IF({ASC[i]}22=0,0,{ASC[i]}28/{ASC[i]}22)", F_PCT)
aws.cell(31, 1, "Most of the saving against AWS as planned comes from dropping Java microservices and Keycloak, not from the platform. Against an AWS server running the same modulith the cost is similar; Vercel's advantage is no servers to patch, a preview per pull request and a simpler deploy.").font = font()

# ---- Neon options -----------------------------------------------------------------------------
title(neo, "Neon options for the PROD database (when to spend more)",
      "Uses the Expected storage and history from 'Assumptions' and the Expected prices from 'Vendor prices (USD)'. Compute units are Neon's 'CU' (about 1 vCPU and 4 GB each).")
neo.cell(3, 1, "Hours in a month").font = font()
c = neo.cell(3, 2, 730)
c.font = font(color=BLUE)
c.number_format = F_INT
header(neo, 4, ["Option", "CU-hours per month", "Price per CU-hour", "Compute (USD)", "Storage + history (USD)", "PROD total (USD / month)", "Difference vs expected option", "What it means"])
opts = [
    ("Launch, scale-to-zero, light use", "=Assumptions!B" + str(AR["neon_prod_cuh"]), f"={VEN}!C{PR['cu_hour']}", "Cheapest; first request after idle waits about a second or so for the database to wake (verify)."),
    ("Launch, scale-to-zero, expected use", "=Assumptions!C" + str(AR["neon_prod_cuh"]), f"={VEN}!C{PR['cu_hour']}", "The Expected line on the Cost sheet."),
    ("Launch, 0.25 CU always on", "=0.25*$B$3", f"={VEN}!C{PR['cu_hour']}", "No cold starts; may be slow when many agents are busy at once (autoscaling helps)."),
    ("Launch, 0.5 CU always on", "=0.5*$B$3", f"={VEN}!C{PR['cu_hour']}", "The High scenario: comfortable headroom, no cold starts."),
    ("Launch, 1 CU always on", "=1*$B$3", f"={VEN}!C{PR['cu_hour']}", "Only if the pricing engine or reports become database-heavy."),
    ("Scale plan, 0.5 CU always on", "=0.5*$B$3", 0.222, "Adds a 30-day restore window, an uptime SLA and protected branches (verify); compute costs about twice as much."),
]
for k, (name, hrs, price, meaning) in enumerate(opts):
    rr = 5 + k
    neo.cell(rr, 1, name).font = font()
    neo.cell(rr, 2, hrs).number_format = F_INT
    neo.cell(rr, 3, price).number_format = F_USD4
    neo.cell(rr, 4, f"=B{rr}*C{rr}").number_format = F_USD2
    neo.cell(rr, 5, f"=Assumptions!C{AR['db_prod_gb']}*{VEN}!C{PR['neon_storage']}+Assumptions!C{AR['hist_prod_gb']}*{VEN}!C{PR['neon_history']}").number_format = F_USD2
    neo.cell(rr, 6, f"=D{rr}+E{rr}").number_format = F_USD2
    neo.cell(rr, 7, f"=F{rr}-$F$6").number_format = F_USD2
    neo.cell(rr, 8, meaning)
    for col in range(1, 9):
        neo.cell(rr, col).font = font(color=BLUE) if (col == 3 and isinstance(price, float)) else font()
neo.cell(12, 1, "The first request after an idle period wakes a scaled-to-zero database. If agents notice it, turn off scale-to-zero on PROD only; UAT can stay on scale-to-zero.").font = font()
for col, w in zip("ABCDEFGH", [38, 18, 18, 16, 22, 24, 26, 100]):
    neo.column_dimensions[col].width = w
neo.freeze_panes = "B5"

# ---- Notes and sources -------------------------------------------------------------------------
notes["A1"] = "Notes, assumptions and sources"
notes["A1"].font = Font(name=FN, bold=True, size=16)
N = [
    ("Given by you", [
        "1,000 registered agents with 50 to 100 online at once; separate UAT and PROD; hosting on Vercel; the Next.js modulith replaces the Java microservices (conversation, 21 Nov 2026).",
        "Auth moves into the app (Keycloak cannot run on Vercel); the 9 existing users are test accounts and are recreated.",
        "Exchange rate LKR 333 per USD: the figure used in the House of Oud cost sheet. Replace with today's rate.",
    ]),
    ("Read from vendor pages (found by search on 2026-11-21)", [
        "Vercel Pro: $20 platform fee with $20 usage credit, $20 per extra seat, 1 TB data transfer, 100 cron jobs per project, function duration up to 300 s, one custom environment included (extra packs $50 per five), Spend Management budgets with auto-pause (default $200).",
        "Vercel Fluid compute: Active CPU billed only while code runs; memory billed for the instance lifetime; 2 GB default memory on Pro; Singapore (sin1) Active CPU listed at $0.16 per hour.",
        "Neon Launch: $0.106 per CU-hour, $0.35 per GB-month storage, $0.20 per GB-month history, restore window up to 7 days; Singapore (ap-southeast-1) is available; Mumbai could not be confirmed.",
        "Vercel Blob: about $0.023 per GB-month, $5 per million uploads, $0.40 per million reads, transfer from $0.05 per GB.",
        "Resend: free tier 3,000 emails a month (third-party guides add a 100 a day cap); Pro $20 for 50,000.",
    ]),
    ("Assumptions you should replace", [
        "Everything with a yellow fill on 'Assumptions': share of agents active, requests per agent, CPU and elapsed time per request, bookings and quotations per month, email volume, Neon compute-hours, database size, seats.",
        "The pricing engine is plain arithmetic and the database does the waiting, so CPU is a few dollars a month at most; the Neon compute line is the one most sensitive to real use.",
        "Replace the estimates with real figures after UAT: Vercel's usage page and Neon's consumption page show the actual hours.",
    ]),
    ("Not in this sheet", [
        "Developer time, the Google Cloud service account (free), GitHub (free for a private repo at this size; verify your plan), and a paid error-tracking or log service unless you add it on 'Assumptions'.",
        "Vercel add-ons such as extra firewall rules or observability plans (check what Pro includes before relying on them).",
        "Payment processing: the FRS excludes payments, so there is no gateway line (the Oud sheet had PayHere).",
    ]),
    ("AWS figures", [
        "'AWS as planned' totals come from Serene_Travels_AWS_Hosting_Plan.pdf (9 Nov 2026).",
        "'AWS running this modulith' is my own estimate built from the House of Oud AWS costing (which used third-party price sites that disagree with each other); it is not a quote.",
        "Neither side includes server patching, failover or your time.",
    ]),
    ("Accuracy", [
        "These are planning estimates, not quotes. Several vendor pages disagree (marked VERIFY on 'Vendor prices (USD)'). Before committing, check each vendor's own pricing page and calculator, set a Vercel spend budget with auto-pause, and set a Neon usage alert.",
    ]),
]
rr = 3
for head, lines in N:
    notes.cell(rr, 1, head).font = font(True)
    notes.cell(rr, 1).fill = fill(SEC)
    rr += 1
    for ln in lines:
        c = notes.cell(rr, 2, ln)
        c.font = font()
        c.alignment = Alignment(wrap_text=True, vertical="top")
        rr += 1
notes.column_dimensions["A"].width = 44
notes.column_dimensions["B"].width = 140

for ws in wb.worksheets:
    ws.sheet_view.showGridLines = True
    for row in ws.iter_rows():
        for c in row:
            if c.font is None or c.font.name != FN:
                c.font = Font(name=FN, size=10, bold=c.font.bold if c.font else False, color=c.font.color if c.font else None)

wb.save(OUT)
print("saved", OUT)
print("cost rows", {k: v for k, v in CR.items() if k in ("t_before", "t_usd", "a_sub", "b_sub")})
