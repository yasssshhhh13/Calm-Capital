import React, { useMemo, useState } from "react";
import { AlertTriangle, Tag, Target, Wallet, Calendar } from "lucide-react";
import { useApp } from "../context.js";
import { CompanyRow, statusLine, DemandBanner } from "../components/IpoCard.jsx";
import { Ic, Seg, Between, Tiles, StatusPill, Empty, Strip, Note, Disclaimer, SkeletonCards } from "../components/ui.jsx";
import { BOARDS, boardIndex, ru, fmt, price } from "../services/format.js";

const PHASES = ["All", "Open", "Upcoming", "Closed"];
const ORDER = { Open: 0, Upcoming: 1, Closed: 2 };

/** Website GMPTab rules: Open, Upcoming and Closed issues that have a valid
 *  (fresh, tracker-backed, pre-listing) Market Demand; Open → Upcoming →
 *  Closed, then highest % first. Tracker names, counts and times are never shown. */
export function DemandScreen() {
  const { data, go } = useApp();
  const [board, setBoard] = useState(0);
  const [phase, setPhase] = useState(0);
  const list = useMemo(() => data.ipos
    .filter((i) => i.status in ORDER && i.marketDemand && (!board || boardIndex(i) === board) && (!phase || i.status === PHASES[phase]))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (b.marketDemand.pct ?? -1e9) - (a.marketDemand.pct ?? -1e9)), [data.ipos, board, phase]);
  const without = data.ipos.filter((i) => i.status in ORDER && !i.marketDemand && (!board || boardIndex(i) === board) && (!phase || i.status === PHASES[phase])).length;

  return (
    <>
      <Between><h2>Unofficial estimates</h2></Between>
      <Strip tone="warn" icon={AlertTriangle}>Market Demand is an unofficial premium collected from public trackers. It is not set or checked by any stock exchange, is not a reliable guide to listing price or returns, and can change or vanish at any time. Never pay, trade or sign up for any deal based on it.</Strip>
      <Seg className="ribbon" label="Board" items={BOARDS} value={board} onChange={setBoard} />
      <Seg className="seg" label="Status" items={PHASES} value={phase} onChange={setPhase} />
      {!data.ready ? <SkeletonCards n={3} /> : list.length ? list.map((i) => {
        const md = i.marketDemand;
        const loss = md.lotProfit != null && md.lotProfit < 0;
        return (
          <div className="card issue" key={i.id} role="link" tabIndex={0} onClick={() => go({ name: "detail", id: i.id })} onKeyDown={(e) => { if (e.key === "Enter") go({ name: "detail", id: i.id }); }}>
            <CompanyRow ipo={i} />
            <DemandBanner md={md} />
            <Tiles items={[
              { icon: Tag, label: "Issue price", value: ru(price(i)) },
              { icon: Target, label: "Est. listing", value: ru(md.estListing), tone: "violet" },
              { icon: Wallet, label: "Est. profit / lot", value: ru(md.lotProfit), tone: loss ? "rose" : "mint" },
            ]} />
            <div className="between split subline">
              <StatusPill status={i.status} />
              <span className="row muted"><Ic as={Calendar} />{statusLine(i)}</span>
            </div>
          </div>
        );
      }) : <Empty title="No current estimates" desc="Estimates appear for open, upcoming and closed IPOs when enough public data is available." />}
      {without ? <Note>{without} other {without === 1 ? "IPO has" : "IPOs have"} no current estimate.</Note> : null}
      <Note>Market Demand · unofficial. Estimates can change or disappear. SEBI has cautioned investors about unofficial premiums.</Note>
      <Disclaimer />
    </>
  );
}
