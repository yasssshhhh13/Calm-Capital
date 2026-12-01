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
    r"(?:restated\s+)?financial\s+(?:information|statements|data|highlights)", re.I)
TOC_RE = re.compile(r"\.{5,}|…{2,}")
UNIT_RE = re.compile(
    r"(?:₹|rs\.?|inr|rupees)\s*\.?\s*(?:in\s+)?(lakhs?|lacs?|million|mn|crores?|cr\.?|billion|bn)\b"
    r"|\bin\s+(lakhs?|lacs?|million|mn|crores?|billion)\b", re.I)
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
    ("epsBasic", re.compile(r"^(?:restated\s+)?basic\b.*(?:eps|earnings|loss)|(?:eps|earnings|loss|profit)\b.*per\s+(?:equity\s+)?share.*\bbasic\b|^basic\s+eps", re.I)),
    ("epsDiluted", re.compile(r"^(?:restated\s+)?diluted\b.*(?:eps|earnings|loss)|(?:eps|earnings|loss|profit)\b.*per\s+(?:equity\s+)?share.*\bdiluted\b", re.I)),
    ("eps", re.compile(r"^(?:restated\s+)?(?:eps\b|(?:earnings|loss|profit)(?:\s*/\s*\(?loss\)?)?\s+per\s+(?:equity\s+)?share)", re.I)),
    ("revenueOps", re.compile(r"^(?:total\s+)?revenue\s+from\s+operations?\b", re.I)),
    ("totalIncome", re.compile(r"^total\s+(?:income|revenue)\b", re.I)),
    ("ebitda", re.compile(r"^(?:adjusted\s+)?ebitda\b(?!\s*(?:margin|%|/|to\b))", re.I)),
    ("pat", re.compile(
        r"^(?:restated\s+)?(?:net\s+)?(?:profit|loss|\(loss\)|profit\s*/\s*\(?loss\)?|\(profit\)/loss)"
        r"(?!.*(?:margin|%|per\s+(?:equity\s+)?share|before\s+tax|attributable\s+to\s+non))"
        r"[^%]*?(?:after\s+tax|for\s+the\s+(?:year|period)|\(pat\)|$)", re.I)),
    ("pat", re.compile(r"^pat\b(?!\s*margin)", re.I)),
    ("netWorth", re.compile(r"^(?:total\s+)?net[\s-]*worth\b|^total\s+equity\b", re.I)),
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
        out.append(t)
    return out


def split_row(line, ncols):
    """Take numeric tokens from the right; the rest is the label."""
    toks = tokens(line)
    vals = []
    while toks and len(vals) < ncols and NUM_TOKEN.match(toks[-1]):
        vals.insert(0, toks.pop())
    return " ".join(toks), vals


def parse_periods(header_lines):
    """Return list of {label, year, month, months} in column order."""
    text = " ".join(header_lines)
    periods = []
    for m in DATE_RE.finditer(text):
        mon = MONTHS[m.group(2).lower()[:3]]
        year = int(m.group(4))
        periods.append({"label": m.group(0).strip(), "year": year, "month": mon})
    if not periods:
        years = [int(y) for y in YEAR_RE.findall(text)]
        # "Financial Year ended March 31, | 2026 2025 2024" → March year-ends
        if years:
            periods = [{"label": f"FY{y}", "year": y, "month": 3} for y in years]
    # duration: "six months ended September 30" etc.
    dur = None
    md = re.search(r"\b(three|six|nine|3|6|9)\s*[- ]?months?\b", text, re.I)
    if md:
        dur = {"three": 3, "six": 6, "nine": 9, "3": 3, "6": 6, "9": 9}[md.group(1).lower()]
    for p in periods:
        p["months"] = 12 if p["month"] == 3 else (dur or None)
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
    periods = parse_periods(hdr)
    if len(periods) > ncols:
        periods = periods[-ncols:]          # intro text crept in: column dates come last
    if len(periods) != ncols:
        # Interleaved multi-line headers: the intro sentence above the unit caption
        # ("as at and for the six months ended September 30, 2025 ... March 31, 2023")
        # lists the periods in column order.
        unit_idx = next((j for j in range(1, d) if UNIT_RE.search(window[j])), d)
        intro = parse_periods(window[1:unit_idx])
        if len(intro) == ncols:
            periods = intro
    if len(periods) != ncols:
        return None
    rows, pending = [], ""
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
            pending = ""
        elif label and not vals:
            # Lowercase / "of ..." / "value of ..." lines wrap the PREVIOUS row's label
            if rows and not pending and re.match(r"^\s*(?:[a-z(]|of\b|value\b|activities\b|[–-]\s*(?:basic|diluted))", label):
                rows[-1] = (clean_label(rows[-1][0] + " " + label), rows[-1][1])
            else:
                pending = (pending + " " + label).strip()[-120:]
        else:
            pending = ""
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


def extract(path, max_pages=150):
    lines = []
    first_text = ""
    with pdfplumber.open(path) as pdf:
        total = len(pdf.pages)
        for pno, page in enumerate(pdf.pages[:max_pages], start=1):
            t = page.extract_text() or ""
            if pno <= 3:
                first_text += t + "\n"
            lines.extend(t.splitlines())
            lines.append(f"=====PAGE {pno + 1}=====")
    out = {"file": path, "pages": total, "firstPagesText": re.sub(r"\s+", " ", first_text)[:1500]}
    best = None
    for i, line in enumerate(lines):
        if HEADING_RE.search(line) and not TOC_RE.search(line):
            cand = parse_candidate(lines, i)
            if cand:
                cand["score"] = score(cand)
                if not best or cand["score"] > best["score"]:
                    best = cand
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
    for key, f in map_fields(best["rows"]).items():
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
