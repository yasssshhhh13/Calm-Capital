import React, { useMemo, useState } from "react";
import { Lock } from "lucide-react";
import { useApp } from "../context.js";
import { scoreState } from "../components/IpoCard.jsx";
import { Card, Pair, Stats, Note, Strip, Seg, Btn, Disclaimer, Empty, Row, Badge, Ic } from "../components/ui.jsx";
import { ru, fmt, band, times, lotValue, subs, price, num, crore, listingGain, ipoName } from "../services/format.js";
import { sortIposLogically, allotmentChance } from "../../App.jsx";

const STATUS_PRI = { Open: 1, Closed: 2, Upcoming: 3 };

/** Profit calculator: IPOs with a price band and lot size (website rule). */
export function CalculatorScreen() {
  const { data, route } = useApp();
  const eligible = useMemo(() => sortIposLogically(data.ipos.filter((i) => price(i) && num(i.lot))), [data.ipos]);
  const [id, setId] = useState(() => (eligible.some((i) => i.id === route.id) ? route.id : eligible[0]?.id));
  const ipo = eligible.find((i) => i.id === id) || eligible[0];
  const [lots, setLots] = useState("1");
  const [listing, setListing] = useState("");
  if (!data.ready) return <Note>Loading…</Note>;
  if (!ipo) return <Empty title="No IPOs to calculate" desc="IPOs appear here once the price band and lot size are announced." />;
  const n = Number(lots);
  const okLots = Number.isSafeInteger(n) && n > 0 && n <= 100000;
  const p = listing === "" ? null : Number(listing);
  const lg = listingGain(ipo);
  const md = ipo.marketDemand;
  const shares = okLots ? n * ipo.lot : null;
  return (
    <>
      <Card>
        <label>Select IPO
          <select value={ipo.id} onChange={(e) => { setId(e.target.value); setListing(""); }}>
            {eligible.map((i) => <option key={i.id} value={i.id}>{ipoName(i)} · {i.status}</option>)}
          </select>
        </label>
        <Stats items={[["Cut-off price", ru(price(ipo))], ["Lot size", fmt(ipo.lot)], ["One lot", ru(lotValue(ipo))]]} />
        <label>Number of lots<input type="number" inputMode="numeric" min="1" step="1" value={lots} onChange={(e) => setLots(e.target.value)} /></label>
        <label>Listing price to test (₹)<input type="number" inputMode="decimal" min="0" step="any" placeholder="Enter a price" value={listing} onChange={(e) => setListing(e.target.value)} /></label>
        <Row>
          {lg ? <button className="badge blue" onClick={() => setListing(String(lg.price))}>Actual listing {ru(lg.price)}</button> : null}
          {!lg && md?.estListing ? <button className="badge sand" onClick={() => setListing(String(md.estListing))}>Est. listing {ru(md.estListing)} · unofficial</button> : null}
        </Row>
      </Card>
      {!okLots ? <Strip tone="warn">Use a positive whole number of lots.</Strip> : (
        <Card>
          <Pair k="Shares" v={fmt(shares)} />
          <Pair k="Investment" v={ru(shares * price(ipo))} />
          {p != null && Number.isFinite(p) && p >= 0 ? (
            <>
              <Pair k="Value at listing" v={ru(shares * p)} />
              <Pair k="Profit / loss" v={<span className={p >= price(ipo) ? "positive" : "negative"}>{ru((p - price(ipo)) * shares)}</span>} />
              <Pair k="Return" v={fmt(((p - price(ipo)) / price(ipo)) * 100, "%")} />
            </>
          ) : <Note>Enter a listing price to see profit or loss.</Note>}
        </Card>
      )}
      <Note>Use your own scenario. Figures exclude brokerage and taxes.</Note>
      <Disclaimer />
    </>
  );
}

/** IPO comparison: same board, Open/Closed, or Upcoming with a price band (website rule). */
export function CompareScreen() {
  const { data, route, premium, openUnlock } = useApp();
  const start = data.ipos.find((i) => i.id === route.id);
  const [board, setBoard] = useState(start?.type === "SME" ? 1 : 0);
  const type = board ? "SME" : "Mainboard";
  const eligible = useMemo(() => data.ipos
    .filter((i) => i.type === type && (i.status === "Open" || i.status === "Closed" || (i.status === "Upcoming" && price(i))))
    .sort((a, b) => STATUS_PRI[a.status] - STATUS_PRI[b.status] || String(a.company).localeCompare(String(b.company))), [data.ipos, type]);
  const [aId, setA] = useState(start?.id);
  const [bId, setB] = useState(null);
  const a = eligible.find((i) => i.id === aId) || eligible[0];
  const b = eligible.find((i) => i.id === bId && i.id !== a?.id) || eligible.find((i) => i.id !== a?.id);
  if (!data.ready) return <Note>Loading…</Note>;
  const rows = [
    ["Status", (i) => i.status],
    ["Price band", band],
    ["Lot size", (i) => fmt(i.lot)],
    ["One lot", (i) => ru(lotValue(i))],
    ["Issue size", (i) => crore(i.issueSize)],
    ["QIB", (i) => times(subs(i).qib)],
    ["NII", (i) => times(subs(i).nii)],
    ["Retail", (i) => times(subs(i).retail)],
    ["Total subscribed", (i) => times(subs(i).total)],
    ["Retail allotment chance", (i) => { const c = allotmentChance(i, "Retail", i?.sub?.retail); return c ? (c.final ? c.text : `${c.text} (est.)`) : "—"; }],
    ["Market Demand · unofficial", (i) => (i.marketDemand ? `${i.marketDemand.value >= 0 ? "+" : ""}${ru(i.marketDemand.value)}` : "—")],
    ["PAT (₹ cr)", (i) => fmt(i.fin?.pat)],
    ["ROE", (i) => fmt(i.fin?.roe, "%")],
    ["P/E", (i) => fmt(i.fin?.pe, "×")],
  ];
  return (
    <>
      <Seg items={["Mainboard", "SME"]} value={board} onChange={(v) => { setBoard(v); setA(null); setB(null); }} label="Board" />
      {eligible.length < 2 ? <Strip>Two {type} issues are needed to compare.</Strip> : (
        <>
          <Card>
            <label>First IPO<select value={a.id} onChange={(e) => setA(e.target.value)}>{eligible.filter((i) => i.id !== b.id).map((i) => <option key={i.id} value={i.id}>{ipoName(i)}</option>)}</select></label>
            <label>Second IPO<select value={b.id} onChange={(e) => setB(e.target.value)}>{eligible.filter((i) => i.id !== a.id).map((i) => <option key={i.id} value={i.id}>{ipoName(i)}</option>)}</select></label>
          </Card>
          <Card>
            <div className="between"><b style={{ flex: 1 }}>{ipoName(a)}</b><small style={{ flex: "none" }}>vs</small><b style={{ flex: 1, textAlign: "right" }}>{ipoName(b)}</b></div>
            {rows.map(([k, f]) => (
              <div key={k} className="split">
                <small style={{ display: "block", textAlign: "center" }}>{k}</small>
                <div className="between"><b>{f(a)}</b><b style={{ textAlign: "right" }}>{f(b)}</b></div>
              </div>
            ))}
            <div className="split">
              <small style={{ display: "block", textAlign: "center" }}>CC Score</small>
              {premium.active ? (
                <div className="between">{[a, b].map((i, n) => { const s = scoreState(i); return <b key={n} style={n ? { textAlign: "right" } : undefined}>{s.kind === "ok" ? `${s.score}/100${s.final ? "" : " (prov.)"}` : s.text}</b>; })}</div>
              ) : <Btn icon={Lock} tone="green" onClick={openUnlock}>Unlock score comparison</Btn>}
            </div>
          </Card>
        </>
      )}
      {!premium.active ? <Card><Row><span className="tile mint"><Ic as={Lock} /></span><div className="grow"><b>Score comparison</b> <Badge tone="mint">Premium</Badge></div></Row></Card> : null}
      <Disclaimer />
    </>
  );
}
