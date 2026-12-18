// Est. listing gain model (NSE mainboard IPOs).
// Trees and backtest numbers come from public/listing-model.json, built by
// scripts/backtest/listing-model.py. This file only evaluates the trees.
import { useEffect, useState } from "react";

let _model = null;
let _loading = null;

export function loadListingModel() {
  if (_model) return Promise.resolve(_model);
  if (!_loading) {
    _loading = fetch("/listing-model.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => { _model = m && Array.isArray(m.trees) ? m : null; return _model; })
      .catch(() => null)
      .finally(() => { if (!_model) _loading = null; });
  }
  return _loading;
}

export function useListingModel() {
  const [m, setM] = useState(_model);
  useEffect(() => {
    let alive = true;
    if (!_model) loadListingModel().then((x) => { if (alive && x) setM(x); });
    return () => { alive = false; };
  }, []);
  return m;
}

const num = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
const lg = (v) => (v == null ? null : Math.log1p(Math.max(0, v)));
const clip = (v, lo, hi) => (v == null ? null : Math.max(lo, Math.min(hi, v)));

/** Same inputs, same transforms as listing-model.py. Missing values stay null. */
export function listingFeatures({ qib, nii, retail, total, issueSize, fin, priceMax }) {
  const pat = num(fin?.pat);
  const revenue = num(fin?.revenue);
  const eps = num(fin?.eps);
  let pe = num(fin?.pe);
  if (pe == null && priceMax && eps && eps > 0) pe = priceMax / eps;
  const margin = pat != null && revenue && revenue > 0 ? (pat / revenue) * 100 : null;
  return {
    lqib: lg(num(qib)), lnii: lg(num(nii)), lretail: lg(num(retail)), ltotal: lg(num(total)),
    lsize: lg(num(issueSize)),
    pe: clip(pe, -200, 500), margin: clip(margin, -200, 500),
    profitable: pat == null ? null : pat > 0 ? 1 : 0,
  };
}

/** Raw model output (% gain) for a feature vector in model.features order. */
export function predictRaw(model, x) {
  let out = model.base;
  for (const tree of model.trees) {
    let i = 0;
    for (;;) {
      const n = tree[i];
      if (n.length === 1) { out += n[0]; break; }
      const v = x[n[0]];
      const left = v == null || Number.isNaN(v) ? n[2] === 1 : v <= n[1];
      i = left ? n[3] : n[4];
    }
  }
  return out;
}

export function predictListingGain(model, feats) {
  const x = model.features.map((f) => (feats[f] == null ? null : feats[f]));
  return predictRaw(model, x);
}

export function bandFor(model, pct) {
  return (model?.backtest?.bands || []).find((b) => (b.from == null || pct >= b.from) && (b.to == null || pct < b.to)) || null;
}
