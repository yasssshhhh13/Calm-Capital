"""
Est. listing gain model for NSE mainboard IPOs.

Trains a small gradient-boosted tree model on scripts/backtest/data
(results.json + verified.json: subscription, issue size, financials and the
NSE-verified listing-day close for 531 IPOs, 2019-2026) and writes
public/listing-model.json:
  - the trees (evaluated in the browser by src/listingModel.js)
  - an honest walk-forward backtest: for each year from 2021, the model is
    trained only on IPOs that listed in earlier years and scored on that year.
    Every accuracy number the site shows comes from this file.

Target: % gain of the NSE listing-day close over the official issue price.
Inputs (all available on the site once bidding closes):
  log(1+subscription) for QIB, NII, retail and total; log(1+issue size in Cr);
  P/E; PAT margin %; profitable (PAT > 0).

Run:  python scripts/backtest/listing-model.py
"""
import json, math, os, re, sys
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = os.path.join(ROOT, "scripts", "backtest", "data")
OUT = os.path.join(ROOT, "public", "listing-model.json")
FEATURES = ["lqib", "lnii", "lretail", "ltotal", "lsize", "pe", "margin", "profitable"]
PARAMS = dict(max_depth=3, learning_rate=0.05, max_iter=300, min_samples_leaf=15,
              l2_regularization=1.0, loss="absolute_error", random_state=0)
BANDS = [(-1e9, 0, "Below 0%"), (0, 10, "0 to 10%"), (10, 25, "10 to 25%"), (25, 50, "25 to 50%"), (50, 1e9, "Above 50%")]


def crore(text):
    if not text:
        return None
    m = re.search(r"([\d,]+(?:\.\d+)?)\s*crore", text.replace("INR", ""), re.I)
    return float(m.group(1).replace(",", "")) if m else None


def clip(v, lo, hi):
    return None if v is None else max(lo, min(hi, float(v)))


def lg(v):
    return math.log1p(max(0.0, float(v))) if v is not None else None


def load():
    rows = json.load(open(os.path.join(D, "results.json"), encoding="utf-8"))["rows"]
    ver = json.load(open(os.path.join(D, "verified.json"), encoding="utf-8"))
    ver = ver if isinstance(ver, list) else next(x for x in ver.values() if isinstance(x, list))
    vmap = {(v["name"], v.get("year")): v for v in ver}
    out = []
    for r in rows:
        v = vmap.get((r["name"], r["year"]), {})
        date = v.get("listingDate")
        if not date or r.get("ret") is None:
            continue
        pat = r.get("pat")
        out.append({
            "name": r["name"], "date": date, "year": int(date[:4]), "ret": float(r["ret"]),
            "lqib": lg(r.get("qib")), "lnii": lg(r.get("nii")), "lretail": lg(r.get("retail")), "ltotal": lg(r.get("total")),
            "lsize": lg(crore(v.get("issueSizeText"))),
            "pe": clip(r.get("pe"), -200, 500), "margin": clip(r.get("margin"), -200, 500),
            "profitable": None if pat is None else (1.0 if pat > 0 else 0.0),
        })
    out.sort(key=lambda x: x["date"])
    return out


def matrix(rows):
    return np.array([[np.nan if r[f] is None else r[f] for f in FEATURES] for r in rows], dtype=float)


def export_trees(model):
    trees = []
    for it in model._predictors:
        nodes = it[0].nodes
        t = []
        for n in nodes:
            if n["is_leaf"]:
                t.append([round(float(n["value"]), 6)])
            else:
                t.append([int(n["feature_idx"]), round(float(n["num_threshold"]), 6),
                          1 if n["missing_go_to_left"] else 0, int(n["left"]), int(n["right"])])
        trees.append(t)
    base = float(np.ravel(model._baseline_prediction)[0])
    return base, trees


def main():
    rows = load()
    X, y = matrix(rows), np.array([r["ret"] for r in rows])
    years = np.array([r["year"] for r in rows])

    preds, actual = [], []
    for Y in range(2021, int(years.max()) + 1):
        tr, te = years < Y, years == Y
        if te.sum() == 0:
            continue
        m = HistGradientBoostingRegressor(**PARAMS).fit(X[tr], y[tr])
        preds.append(m.predict(X[te]))
        actual.append(y[te])
    p, a = np.concatenate(preds), np.concatenate(actual)
    err = np.abs(p - a)
    bands = []
    for lo, hi, label in BANDS:
        sel = (p >= lo) & (p < hi)
        if sel.sum() == 0:
            continue
        bands.append({"from": lo if lo > -1e8 else None, "to": hi if hi < 1e8 else None, "label": label, "n": int(sel.sum()),
                      "actualMedian": round(float(np.median(a[sel])), 1),
                      "listedUp5Pct": round(float((a[sel] >= 5).mean() * 100), 1)})
    backtest = {
        "n": int(len(a)), "firstYear": 2021, "lastYear": int(years.max()),
        "medianError": round(float(np.median(err)), 1),
        "within10Pct": round(float((err <= 10).mean() * 100), 1),
        "within20Pct": round(float((err <= 20).mean() * 100), 1),
        "call5Pct": round(float(((a >= 5) == (p >= 5)).mean() * 100), 1),
        "bands": bands,
    }

    final = HistGradientBoostingRegressor(**PARAMS).fit(X, y)
    base, trees = export_trees(final)
    # A few reference predictions so the JS evaluator can be checked against sklearn.
    idx = list(range(0, len(rows), max(1, len(rows) // 12)))
    checks = [{"x": [None if np.isnan(v) else round(float(v), 6) for v in X[i]], "pred": round(float(final.predict(X[i:i + 1])[0]), 4)} for i in idx]

    out = {
        "version": 1,
        "target": "NSE listing-day close vs official issue price, %",
        "trainedOn": {"n": len(rows), "from": rows[0]["date"], "to": rows[-1]["date"], "segment": "NSE mainboard"},
        "features": FEATURES, "base": round(base, 6), "trees": trees,
        "backtest": backtest, "checks": checks,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    print(json.dumps({k: v for k, v in out.items() if k not in ("trees", "checks")}, indent=1))
    print("wrote", OUT, os.path.getsize(OUT), "bytes,", len(trees), "trees")


if __name__ == "__main__":
    sys.exit(main())
