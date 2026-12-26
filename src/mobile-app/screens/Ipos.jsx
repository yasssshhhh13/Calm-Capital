import React, { useMemo, useState } from "react";
import { Calendar, Search } from "lucide-react";
import { useApp } from "../context.js";
import { IpoCard, CompanyRow, ScoreChip, scoreState } from "../components/IpoCard.jsx";
import { Ic, Seg, Between, Empty, Btn, Strip, Disclaimer, Fresh, SkeletonCards, Badge, Card } from "../components/ui.jsx";
import { STATUS, BOARDS, boardIndex, times, subs, daysFromToday } from "../services/format.js";
import { sortIposLogically } from "../../App.jsx";
import { LISTING_STRENGTH_TOTAL, LISTING_STRENGTH_YEARS } from "../../ipoCore.js";

// Per-status board filter survives tab switches within the session.
const boardMemory = {};

function matchQuery(i, q) {
  if (!q) return true;
  const hay = `${i.company || ""} ${i.displayName || ""} ${i.sector || ""} ${i.registrar || ""} ${i.symbol || ""}`.toLowerCase();
  return hay.includes(q.toLowerCase().trim());
}

export function IposScreen() {
  const { data, refresh, route, go } = useApp();
  const status = route.status || 0;
  const [board, setBoardState] = useState(boardMemory[status] || 0);
  const [q, setQ] = useState("");
  const setBoard = (b) => { boardMemory[status] = b; setBoardState(b); };

  const list = useMemo(() => {
    if (status === 4) {
      // Website score page: Open, Closed, Upcoming opening within 7 days, Listed.
      const pri = { Open: 1, Closed: 2, Upcoming: 3, Listed: 4 };
      return data.ipos
        .filter((i) => i.status !== "Upcoming" || (daysFromToday(i.open) ?? 99) <= 7)
        .sort((a, b) => pri[a.status] - pri[b.status]);
    }
    return sortIposLogically(data.ipos.filter((i) => i.status === STATUS[status]));
  }, [data.ipos, status]);
  const searched = list.filter((i) => matchQuery(i, q));
  const shown = searched.filter((i) => !board || boardIndex(i) === board);
  const label = status === 4 ? "CC Score" : `${STATUS[status]} IPOs`;

  return (
    <>
      <Seg className="ribbon" label="Board" items={BOARDS.map((b, n) => `${b} (${searched.filter((i) => !n || boardIndex(i) === n).length})`)} value={board} onChange={setBoard} />
      <label className="row" style={{ position: "relative" }} aria-label="Search this list">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company, sector or registrar" style={{ paddingLeft: 36, marginTop: 0 }} />
        <span style={{ position: "absolute", left: 11, top: 12, color: "var(--muted)" }}><Ic as={Search} /></span>
      </label>
      <Between><h2>{status === 4 ? "Calm Capital Score" : label}</h2></Between>
      {status === 4 ? <ScoreIntro /> : null}
      {!data.ready ? <SkeletonCards n={3} /> : data.error && !data.ipos.length ? (
        <Empty title="Unable to load IPOs" desc="Check your connection and try again."><Btn tone="light" onClick={refresh}>Try again</Btn></Empty>
      ) : shown.length ? (
        status === 4 ? shown.map((i) => <ScoreCard key={i.id} ipo={i} />) : shown.map((i) => <IpoCard key={i.id} ipo={i} research />)
      ) : (
        <>
          <Empty title={q ? "No matching IPOs" : `No ${status === 4 ? "scored" : STATUS[status].toLowerCase()} IPOs`} desc={q ? "Try another company, sector or registrar." : "Try another status or board."} />
          {status === 0 && !q ? <Btn icon={Calendar} tone="light" onClick={() => go({ name: "ipos", status: 1 }, { replace: true })}>See upcoming IPOs</Btn> : null}
        </>
      )}
      <Disclaimer />
    </>
  );
}

function ScoreIntro() {
  const { premium, openUnlock } = useApp();
  return premium.active
    ? <Strip>Three tests on subscription demand, financial strength and QIB demand. Provisional while bidding is open. Based on past data ({LISTING_STRENGTH_TOTAL} NSE mainboard IPOs, {LISTING_STRENGTH_YEARS}), not a guarantee.</Strip>
    : <Strip>CC Score is for Premium members. <button className="link" onClick={openUnlock} style={{ minHeight: 0 }}>Unlock</button></Strip>;
}

function ScoreCard({ ipo }) {
  const { premium } = useApp();
  const st = premium.active ? scoreState(ipo) : null;
  const d = subs(ipo);
  return (
    <Card>
      <CompanyRow ipo={ipo} />
      <Between>
        <Badge tone={ipo.status === "Open" ? "mint" : "blue"}>{ipo.status}</Badge>
        <small>{ipo.status === "Upcoming" ? "Awaiting bids" : d.total != null ? `${times(d.total)} subscribed` : "Awaiting data"}</small>
      </Between>
      <div className="between split">
        <b>CC Score{st?.kind === "ok" ? <small style={{ fontWeight: 500 }}> · {st.final ? "Final" : "Provisional"}</small> : null}</b>
        <ScoreChip ipo={ipo} compact />
      </div>
    </Card>
  );
}
