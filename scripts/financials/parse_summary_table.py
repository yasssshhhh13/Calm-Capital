"""
Parse the "Summary of (Restated) Financial Information" table from an Indian
IPO offer document (RHP / DRHP / Prospectus / abridged prospectus).

SEBI's ICDR format requires this table in the "Offer Document Summary"
section of every mainboard and SME document, e.g.

    Summary of Restated Consolidated Financial Information
    (in ₹ million, except per share data)
    Particulars        March 31, 2026  March 31, 2025  March 31, 2024
    Net worth(2)             4,657.51        1,842.20        1,209.84
    Revenue from operations(3) 47,324.50    36,171.77       23,505.82
    ...

Usage:  python -I parse_summary_table.py <file.pdf> [--max-pages 150]
Prints one JSON object to stdout. All money values are normalised to ₹ crore.
Never guesses: if units or periods can't be read, it reports an error.
"""
import json
import re
import sys

import pdfplumber

MONTHS = {m: i + 1 for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}

HEADING_RE = re.compile(
    r"summary\s+of\s+(?:the\s+)?(?:selected\s+|key\s+)?(?:restated\s+)?(?:consolidated\s+|standalone\s+|combined\s+)?"
    r"(?:restated\s+)?financial\s+(?:information|statements|data|highlights)"
    # SME documents often put the full restated P&L under the summary section
    r"|statement\s+of\s+(?:restated\s+)?profit\s*(?:and|&)\s*loss.*restated"
    r"|restated\s+(?:(?:consolidated|standalone|combined)\s*/?\s*)*statement\s+of\s+profit\s*(?:and|&)\s*loss"
    r"|restated\s+summary\s+of\s+(?:statement\s+of\s+)?(?:profit\s*(?:and|&)\s*loss|assets\s+and\s+liabilities)"
    r"|restated\s+statement\s+of\s+assets\s+and\s+liabilities", re.I)
TOC_RE = re.compile(r"\.{5,}|…{2,}")
UNIT_RE = re.compile(
    r"(?:₹|rs\.?|inr|rupees)\s*[.'’‘`]?\s*(?:in\s+)?(lakhs?|lacs?|millions?|mn|crores?|cr\.?|billions?|bn)\b"
    r"|\bin\s+(lakhs?|lacs?|millions?|mn|crores?|billions?)\b", re.I)
UNIT_TO_CRORE = {"lakh": 0.01, "lac": 0.01, "million": 0.1, "mn": 0.1, "crore": 1.0, "cr": 1.0,
                 "billion": 100.0, "bn": 100.0}

DATE_RE = re.compile(
    r"(?:(\d{1,2})(?:st|nd|rd|th)?\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*"
    r"(\d{1,2})?(?:st|nd|rd|th)?,?\s*(20\d{2})", re.I)
YEAR_RE = re.compile(r"(?:fy\s*|fiscal\s*)?\b(20\d{2})\b", re.I)

NUM_TOKEN = re.compile(r"^\(?[-–—]?\(?[\d,]*\.?\d+\)?%?\)?$|^[-–—]$|^nil$|^n\.?a\.?$", re.I)

MONEY_FIELDS = {"revenueOps", "totalIncome", "ebitda", "pat", "netWorth", "borrowings"}
FIELD_PATTERNS = [
    # EPS first: "Restated Loss per equity share – Basic" must not be read as PAT
    ("epsBasic", re.compile(r"^(?:restated\s+)?basic\s*(?:/|and|&)\s*diluted\b|^(?:restated\s+)?basic\b.*(?:eps|earnings|loss)|(?:eps|earnings|loss|profit)\b.*per\s+(?:equity\s+)?share.*\bbasic\b|^basic\s+eps", re.I)),
    ("epsDiluted", re.compile(r"^(?:restated\s+)?diluted\b.*(?:eps|earnings|loss)|(?:eps|earnings|loss|profit)\b.*per\s+(?:equity\s+)?share.*\bdiluted\b", re.I)),
    ("eps", re.compile(r"^(?:restated\s+)?(?:eps\b|(?:earnings|loss|profit)(?:\s*/\s*\(?loss\)?)?\s+per\s+(?:equity\s+)?share)", re.I)),
    ("revenueOps", re.compile(r"^(?:total\s+)?revenue\s+from\s+operations?\b", re.I)),
    ("totalIncome", re.compile(r"^total\s+(?:income|revenue)\b", re.I)),
    ("ebitda", re.compile(r"^(?:adjusted\s+)?ebitda\b(?!\s*(?:margin|%|/|to\b))", re.I)),
    ("pat", re.compile(
        r"^(?:restated\s+)?(?:net\s+)?(?:profit|loss|\(loss\)|profit\s*/\s*\(?loss\)?|\(profit\)/loss)"
        r"(?!.*(?:margin|%|per\s+(?:equity\s+)?share|\bbefore\b|attributable\s+to\s+non))"
        r"[^%]*?(?:after\s+tax|for\s+the\s+(?:year|period)|\(pat\)|$)", re.I)),
    ("pat", re.compile(r"^pat\b(?!\s*margin)", re.I)),
    ("netWorth", re.compile(r"^(?:total\s+)?net[\s-]*worth\b|^total\s+(?:shareholders[’\x27]?\s+)?equity\b(?!\s*(?:and|&)\s*liabilit)", re.I)),
    ("borrowings", re.compile(r"^(?:total\s+)?borrowings?\b(?!.*ratio)", re.I)),
    ("ronw", re.compile(r"^(?:ronw|return\s+on\s+(?:average\s+)?(?:net\s*worth|equity))", re.I)),
    ("nav", re.compile(r"^net\s+asset\s+value", re.I)),
]
STOP_RE = re.compile(r"^(?:notes?\s*:|\(?1\)?\s*[\"“]?\s*net\s*worth\s+(?:is|means|has)|for\s+further\s+details|\d{1,2}\.\s+(?:auditor|qualification))", re.I)


def clean_label(s):
    s = re.sub(r"\(\s*\d{1,2}\s*\)", " ", s)              # footnote markers (1) (9)
    s = re.sub(r"\(\s*(?:in\s+)?(?:₹|rs\.?|inr|%)[^)]*\)", " ", s, flags=re.I)  # (in ₹) (%)
    s = re.sub(r"^\s*\d{1,2}[.)]?\s+", "", s)              # leading serial no.
    s = re.sub(r"^\s*[-–—•]+\s*", "", s)                  # leading bullet/dash
    s = re.sub(r"^\s*(?:x{0,2}(?:ix|iv|v?i{0,3})|[a-h])[.)]?\s+(?=[A-Za-z])", "", s, flags=re.I)  # "IX ", "III ", "a) "
    s = re.sub(r"[*#^$]+", " ", s)
    return re.sub(r"\s+", " ", s).strip(" :-")


def parse_num(tok):
    t = tok.strip().replace(",.", ".").replace("–", "-").replace("—", "-")
    if t in ("-",) or re.fullmatch(r"nil|n\.?a\.?", t, re.I):
        return 0.0 if t.lower() == "nil" or t == "-" else None
    neg = t.startswith("(") and t.endswith(")") or t.startswith("-")
    t = t.strip("()%").lstrip("-").replace(",", "")
    try:
        v = float(t)
    except ValueError:
        return None
    return -v if neg else v


def tokens(line):
    """Split a row; drop footnote markers like "(1)" that directly follow a word
    (a real bracketed negative value always follows another number)."""
    toks = line.replace("₹", " ").split()
    out = []
    for t in toks:
        if re.fullmatch(r"\(\d{1,2}\)", t) and out and re.search(r"[A-Za-z)]$", out[-1]) and not NUM_TOKEN.match(out[-1]):
            continue
        # footnote symbols glued to a value: "(63.59)*", "2,895.06#", "13.82^"
        if re.search(r"\d\)?[*#^@$†]+$", t):
            t = re.sub(r"[*#^@$†]+$", "", t)
        out.append(t)
    return out


def split_row(line, ncols):
    """Take numeric tokens from the right; the rest is the label."""
    toks = tokens(line)
    vals = []
    while toks and len(vals) < ncols and NUM_TOKEN.match(toks[-1]):
        vals.insert(0, toks.pop())
    return " ".join(toks), vals


PERIOD_SCAN_RE = re.compile(
    DATE_RE.pattern
    + r"|(?P<fy>(?:fiscals?|financial\s+years?|fy)\s*['’]?\s*(?P<fyy>20\d{2}))"
    + r"|(?P<nd>\b(?P<ndd>\d{1,2})[/.-](?P<ndm>\d{1,2})[/.-](?P<ndy>20\d{2})\b)"   # 30/09/2025
    + r"|(?P<bare>\b20\d{2}\b)", re.I)


def parse_periods(header_lines):
    """Return list of {label, year, month, months} in column order.

    Reads, in text order, full dates ("June 30, 2026", "31st March 2025") and
    fiscal years ("Fiscal 2026", "Fiscals 2026, 2025 and 2024", "FY2025").
    A bare year only counts when it continues a fiscal-year list.
    """
    text = " ".join(header_lines)
    periods, last_kind, last_end = [], None, 0
    # "Fiscal Year ended (on) March 31, | 2026 2025 2024": bare years are March year-ends
    march_ctx = bool(re.search(r"years?\s+ended\s+(?:on\s+)?march\s*31\s*,?(?!\s*20\d{2})", text, re.I))
    for m in PERIOD_SCAN_RE.finditer(text):
        if m.group(4):  # full date (DATE_RE's year group)
            mon = MONTHS[m.group(2).lower()[:3]]
            periods.append({"label": m.group(0).strip(), "year": int(m.group(4)), "month": mon})
            last_kind = "date"
        elif m.group("nd") and 1 <= int(m.group("ndm")) <= 12:
            mon, yr = int(m.group("ndm")), int(m.group("ndy"))
            names = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
            periods.append({"label": f"{names[mon]} {m.group('ndd')}, {yr}", "year": yr, "month": mon})
            last_kind = "date"
        elif m.group("fy"):
            periods.append({"label": f"FY{m.group('fyy')}", "year": int(m.group("fyy")), "month": 3})
            last_kind = "fy"
        elif m.group("bare") and (march_ctx or (last_kind == "fy" and re.fullmatch(r"[\s,]*(?:and|&)?[\s,]*", text[last_end:m.start()], re.I))):
            y = int(m.group("bare"))
            periods.append({"label": f"FY{y}", "year": y, "month": 3})
        else:
            last_kind = None if not m.group("bare") else last_kind
            last_end = m.end()
            continue
        last_end = m.end()
    if not periods:
        years = [int(y) for y in YEAR_RE.findall(text)]
        # "Financial Year ended March 31, | 2026 2025 2024" → March year-ends.
        # A repeated year means a stub period is hiding in there: don't guess.
        if years and len(set(years)) == len(years):
            periods = [{"label": f"FY{y}", "year": y, "month": 3} for y in years]
    # duration: "six months ended September 30" etc.
    dur = None
    md = re.search(r"\b(three|six|nine|3|6|9)\s*[- ]?months?\b", text, re.I)
    if md:
        dur = {"three": 3, "six": 6, "nine": 9, "3": 3, "6": 6, "9": 9}[md.group(1).lower()]
    for p in periods:
        # Indian financial year starts 1 April: Jun → 3 months, Sep → 6, Dec → 9.
        p["months"] = 12 if p["month"] == 3 else (dur or (p["month"] - 3) % 12 or None)
        p["fy"] = f"FY{p['year'] if p['month'] <= 3 else p['year'] + 1}"
        if p["months"] != 12:
            p["label"] = f"{['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][p['month']]} {p['year']}"
            p["stub"] = True
    return periods


def trailing_numbers(line):
    toks = tokens(line)
    n = 0
    while toks and NUM_TOKEN.match(toks[-1]):
        toks.pop()
        n += 1
    return n, " ".join(toks)


def is_data_row(line):
    n, label = trailing_numbers(line)
    if n < 1 or len(re.findall(r"[A-Za-z]", label)) < 3 or len(DATE_RE.findall(line)) >= 2:
        return False
    vals = tokens(line)[-n:]
    if all(re.fullmatch(r"(?:FY)?20\d{2}", v, re.I) for v in vals):
        return False  # "Particulars 2026 2025 2024" is a header row
    return True


def split_header_periods(hdr, ncols):
    """Last resort for headers whose dates are split across lines, e.g.
         "ended March   ended March   ended March"
         "June 30, 2026   31, 2026   31, 2025   31, 2024"
    Collect every period end (full dates + "31, YYYY" fragments = 31 March),
    and order them the way the header's own years run (usually newest first).
    Only returns a result when the count matches the data columns exactly."""
    text = " ".join(hdr)
    # 1) Full dates + "31, YYYY" fragments, ordered like the header's years.
    found, spans = [], []
    for m in DATE_RE.finditer(text):
        found.append((int(m.group(4)), MONTHS[m.group(2).lower()[:3]]))
        spans.append((m.start(), m.end()))
    rest = "".join(" " if any(a <= k < b for a, b in spans) else ch for k, ch in enumerate(text))
    for m in re.finditer(r"\b31\s*,?\s*(20\d{2})\b", rest):
        found.append((int(m.group(1)), 3))
    found = list(dict.fromkeys(found))  # headers often repeat a date across wrapped cells
    if len(found) == ncols and len(set(found)) == ncols:
        years_in_text = [int(y) for y in re.findall(r"\b(20\d{2})\b", text)]
        ascending = len(years_in_text) >= 2 and years_in_text[0] < years_in_text[-1]
        # Standard layout: part-year stubs first, then full years; each group newest first.
        stubs = sorted([f for f in found if f[1] != 3], reverse=not ascending)
        fulls = sorted([f for f in found if f[1] == 3], reverse=not ascending)
        found = stubs + fulls if not ascending else fulls + stubs
        months_name = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        return parse_periods([" ".join(f"{months_name[mo]} 30, {y}" if mo != 3 else f"March 31, {y}" for y, mo in found)])
    # 2) Zip month names, day numbers and years in reading order:
    #    "As at June | As at March ... | 30, 2026 31, 2026 31, 2025 March 31, | 2024"
    mon_words = [MONTHS[w.lower()[:3]] for w in re.findall(
        r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b", text, re.I)
        if w.lower()[:3] in MONTHS and not re.fullmatch(r"months?", w, re.I)]
    # day numbers: "30, 2026" (month-first) or "31 March" / "31st July" (day-first)
    days = [int(x) for x in re.findall(
        r"\b(\d{1,2})(?:st|nd|rd|th)?(?=\s*,|\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b)", text, re.I)]
    yrs = [int(y) for y in re.findall(r"\b(20\d{2})\b", text)]
    if len(mon_words) == len(days) == len(yrs) == ncols:
        names = ["", "January", "February", "March", "April", "May", "June", "July", "August",
                 "September", "October", "November", "December"]
        zipped = parse_periods([" ".join(f"{names[mo]} {dd}, {yy}" for mo, dd, yy in zip(mon_words, days, yrs))])
        if len(zipped) == ncols:
            return zipped
    return []


def parse_candidate(lines, i):
    """Parse the table that follows heading line i. Returns dict or None."""
    window = lines[i:i + 90]
    unit = None
    for w in window[:14]:
        mu = UNIT_RE.search(w)
        if mu:
            unit = (mu.group(1) or mu.group(2)).lower().rstrip(".")
            break
    # first data row
    d = next((j for j in range(1, min(len(window), 45)) if is_data_row(window[j])
              and not UNIT_RE.search(window[j])), None)
    if d is None:
        return None
    # typical column count = most common trailing-number count among first rows
    counts = [trailing_numbers(w)[0] for w in window[d:d + 14] if is_data_row(w)]
    ncols = max(set(counts), key=counts.count) if counts else 0
    if ncols < 1 or ncols > 8:
        return None
    # header block: contiguous lines right above the first data row, back to the caption
    hdr = []
    for j in range(d - 1, 0, -1):
        w = window[j]
        if UNIT_RE.search(w) or HEADING_RE.search(w) or w.startswith("=====PAGE"):
            break
        hdr.insert(0, w)
        if len(hdr) >= 6:
            break
    # Periods: the intro sentence above the unit caption ("for the three months
    # ended June 30, 2026 and for the Fiscals 2026, 2025 and 2024") lists the
    # periods in true column order, whereas multi-line headers are often
    # scrambled by PDF text extraction. Prefer it; fall back to the header.
    unit_idx = next((j for j in range(1, d) if UNIT_RE.search(window[j])), d)
    periods = parse_periods(window[1:unit_idx])
    if len(periods) != ncols:
        periods = parse_periods(hdr)
        if len(periods) > ncols:
            periods = periods[-ncols:]      # intro text crept in: column dates come last
    if len(periods) != ncols:
        periods = split_header_periods(hdr, ncols)
    if len(periods) != ncols:
        return None
    rows, pending, orphan = [], "", None
    for w in window[d:]:
        if w.startswith("=====PAGE"):
            pending = ""
            continue
        if not is_data_row(w) and (len(DATE_RE.findall(w)) >= 2 or re.search(r"\b20\d{2}\s+20\d{2}\b", w)
                                   or re.fullmatch(r"\s*(?:\((?:consolidated|standalone)\)\s*)+", w, re.I)
                                   or re.match(r"\s*as\s+at|\s*particulars\b", w, re.I)):
            pending = ""
            continue  # header repeated on the next page
        if STOP_RE.search(w.strip()):
            break
        label, vals = split_row(w, ncols)
        if vals and len(vals) == ncols and re.search(r"[A-Za-z]", (pending + label)):
            rows.append((clean_label((pending + " " + label).strip()), vals))
            pending, orphan = "", None
        elif vals and len(vals) == ncols and not label and not pending:
            orphan = vals  # numbers printed on the line ABOVE their label
        elif label and not vals:
            if orphan and re.match(r"^\s*[A-Z]", label):
                rows.append((clean_label(label), orphan))
                orphan = None
            # Lowercase / "of ..." / "value of ..." lines wrap the PREVIOUS row's label,
            # as does any line after a label left hanging ("Revenue from" | "Operations").
            elif rows and not pending and (
                    re.match(r"^\s*(?:[a-z(]|of\b|value\b|activities\b|[–-]\s*(?:basic|diluted))", label)
                    or re.search(r"\b(?:from|of|per|for|and|to|on|in|the|after|before|attributable)\s*$", rows[-1][0], re.I)):
                rows[-1] = (clean_label(rows[-1][0] + " " + label), rows[-1][1])
            else:
                pending = (pending + " " + label).strip()[-120:]
        else:
            pending, orphan = "", None
    if len(rows) < 3:
        return None
    return {"heading": lines[i].strip(), "unitRaw": unit, "periods": periods, "rows": rows}


def map_fields(rows):
    fields = {}
    for label, vals in rows:
        for key, rx in FIELD_PATTERNS:
            if rx.search(label):
                if key not in fields:
                    fields[key] = {"label": label, "raw": vals}
                break
    return fields


def score(cand):
    f = map_fields(cand["rows"])
    s = 0
    if "pat" in f: s += 3
    if "revenueOps" in f or "totalIncome" in f: s += 3
    for k in ("netWorth", "epsBasic", "eps", "ronw", "ebitda", "borrowings"):
        if k in f: s += 1
    if cand["unitRaw"]: s += 1
    return s


def clean_cell(c):
    c = (c or "").replace("\n", " ").strip()
    # "7 0 6 . 8 4" → "706.84" (letter-spaced numbers from some PDF generators)
    if re.fullmatch(r"\(?(?:[\d,.]\s){2,}[\d,.)]+%?\)?", c):
        c = c.replace(" ", "")
    return c


def cells_candidate(pdf, page_numbers):
    """Engine B: read ruled tables cell by cell, so labels stay intact even when
    they wrap onto several lines. Returns the best candidate, like parse_candidate."""
    best = None
    for pno in page_numbers:
        if pno < 1 or pno > len(pdf.pages):
            continue
        page = pdf.pages[pno - 1]
        page_text = page.extract_text() or ""
        unit = None
        for ln in page_text.splitlines()[:80]:
            mu = UNIT_RE.search(ln)
            if mu:
                unit = (mu.group(1) or mu.group(2)).lower().rstrip(".")
                break
        for tb in page.extract_tables():
            rows, header = [], []
            for r in tb:
                cells = [clean_cell(c) for c in r]
                label = next((c for c in cells if re.search(r"[A-Za-z]{3}", c)), "")
                vals = [c for c in cells if c and c != label and NUM_TOKEN.match(tokens(c)[0] if tokens(c) else "")]
                vals = [tokens(v)[0] for v in vals]
                if label and vals and not all(re.fullmatch(r"20\d{2}", v) for v in vals):
                    rows.append((clean_label(label), vals))
                elif not rows:
                    header.append(" ".join(c for c in cells if c))
            if len(rows) < 3:
                continue
            if re.search(r"pro\s*-?\s*forma", " ".join(header), re.I):
                continue  # never use pro forma figures
            counts = [len(v) for _, v in rows]
            ncols = max(set(counts), key=counts.count)
            rows = [(l, v) for l, v in rows if len(v) == ncols]
            periods = parse_periods(header)
            if len(periods) != ncols:
                periods = split_header_periods(header, ncols)
            if len(periods) != ncols:
                continue
            cand = {"heading": f"(table on page {pno})", "unitRaw": unit, "periods": periods, "rows": rows}
            cand["score"] = score(cand)
            if not best or cand["score"] > best["score"]:
                best = cand
    return best


def extract(path, max_pages=150):
    lines, line_page = [], []
    first_text = ""
    with pdfplumber.open(path) as pdf:
        total = len(pdf.pages)
        for pno, page in enumerate(pdf.pages[:max_pages], start=1):
            t = page.extract_text() or ""
            if pno <= 3:
                first_text += t + "\n"
            for ln in t.splitlines():
                lines.append(ln)
                line_page.append(pno)
            lines.append(f"=====PAGE {pno + 1}=====")
            line_page.append(pno)
        out = {"file": path, "pages": total, "firstPagesText": re.sub(r"\s+", " ", first_text)[:1500]}
        best, heading_pages, all_cands = None, [], []
        for i, line in enumerate(lines):
            if HEADING_RE.search(line) and not TOC_RE.search(line):
                # Pro forma tables are hypothetical figures, never the restated ones.
                if re.search(r"pro\s*-?\s*forma", line, re.I) and not re.search(r"restated", line, re.I):
                    continue
                heading_pages.append(line_page[i])
                cand = parse_candidate(lines, i)
                if cand:
                    cand["score"] = score(cand)
                    all_cands.append(cand)
                    if not best or cand["score"] > best["score"]:
                        best = cand
        # Engine B (table cells) when the text engine missed PAT or revenue.
        # Always let the cell engine compete: it keeps wrapped labels intact and
        # the more complete table (more recognised fields) wins.
        if heading_pages:
            pages = sorted({q for h in heading_pages[:8] for q in (h, h + 1, h + 2)})
            cb = cells_candidate(pdf, pages)
            if cb and (not best or cb["score"] > best["score"]):
                best = cb
    if not best or best["score"] < 6:
        out["error"] = "summary table not found"
        if best:
            out["rawRows"] = best["rows"][:12]
        return out
    unit = best["unitRaw"]
    factor = next((f for k, f in UNIT_TO_CRORE.items() if unit and unit.startswith(k)), None)
    out.update({"heading": best["heading"], "unitRaw": unit, "periods": best["periods"]})
    if factor is None:
        out["error"] = "unit not stated in table caption"
        out["rawRows"] = best["rows"]
        return out
    fields = {}
    sources = [best] + [c for c in all_cands if c is not best]
    for cand in sources:
        # Fill gaps (e.g. net worth from the restated balance sheet) only from
        # tables of the same document with identical period columns and units.
        if cand is not best and ([p["label"] for p in cand["periods"]] != [p["label"] for p in best["periods"]]
                                 or (cand["unitRaw"] or "")[:4] != (unit or "")[:4]):
            continue
        for key, f in map_fields(cand["rows"]).items():
            if key in fields:
                continue
            nums = [parse_num(v) for v in f["raw"]]
            if key in MONEY_FIELDS:
                nums = [None if n is None else round(n * factor, 2) for n in nums]
            fields[key] = {"label": f["label"], "values": nums}
    out["fields"] = fields
    out["rawRows"] = best["rows"]
    return out


if __name__ == "__main__":
    args = sys.argv[1:]
    mp = 150
    if "--max-pages" in args:
        mp = int(args[args.index("--max-pages") + 1])
    print(json.dumps(extract(args[0], mp)))  # ASCII-escaped: safe on any console encoding
