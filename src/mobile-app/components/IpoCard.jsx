import React, { useState } from "react";
import { Bookmark, Check, Lock, Calendar, ChevronRight, Tag, Package, Wallet, Flame, TrendingUp, TrendingDown, Clock, Activity } from "lucide-react";
import { calculateCalmCapitalScore, isFinalScoreReady } from "../../ipoCore.js";
import { getAvatarSources } from "../../App.jsx";
import { useApp } from "../context.js";
import { Ic, Badge, Tiles, Pill, cx } from "./ui.jsx";
import { band, fmt, ru, lotValue, boardIndex, day, ipoName, initials, tint, subs, times, listingGain, relDay, daysFromToday } from "../services/format.js";

/** Company logo: the website's own logo sources, then initials (never invented). */
export function Logo({ ipo, small = false }) {
  const name = ipoName(ipo);
  const sources = getAvatarSources(String(ipo?.company || name).trim(), ipo?.logo || null, ipo?.website || null);
  const [i, setI] = useState(0);
  const src = sources[i];
  return (
    <span className={cx("logo", small && "sm")} style={src ? undefined : { background: tint(ipo?.id || name) }}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setI((n) => n + 1)} /> : initials(name)}
    </span>
  );
}

export function SaveButton({ ipo }) {
  const { watchlist, toast } = useApp();
  const saved = watchlist.ids.includes(ipo.id);
  return (
    <button className={cx("bookmark", saved && "saved")} aria-label={saved ? `Remove ${ipoName(ipo)} from watchlist` : `Save ${ipoName(ipo)} to watchlist`}
      onClick={(e) => { e.stopPropagation(); watchlist.toggle(ipo.id); toast(saved ? "Removed from watchlist" : "Added to watchlist"); }}>
      <Ic as={saved ? Check : Bookmark} />
    </button>
  );
}

export function CompanyRow({ ipo, save = true }) {
  const { go } = useApp();
  return (
    <div className="row">
      <Logo ipo={ipo} />
      <div className="grow">
        <button className="name" onClick={(e) => { e.stopPropagation(); go({ name: "detail", id: ipo.id }); }}>{ipoName(ipo)}</button>
        <div className="tagline">
          <Badge tone={boardIndex(ipo) === 2 ? "sand" : "blue"}>{ipo.type === "SME" ? "SME" : "Mainboard"}</Badge>
          {ipo.sector ? <small>{ipo.sector}</small> : null}
        </div>
      </div>
      {save ? <SaveButton ipo={ipo} /> : null}
    </div>
  );
}

/** Score state for one IPO, using the website's own functions. */
export function scoreState(ipo) {
  if (ipo.status === "Upcoming") return { kind: "pending", text: "Pending" };
  const s = calculateCalmCapitalScore(ipo);
  const d = subs(ipo);
  // Website shows a score once subscription exists; with no bids yet it is pending.
  if (d.total == null && d.nii == null && d.qib == null) return { kind: "pending", text: "Awaiting bids" };
  // Missing verified financials make the score incomplete, so it is never
  // presented as final (the financial test is shown as Pending).
  return { kind: "ok", score: s.score, final: isFinalScoreReady(ipo) && !s.breakdown.finPending, breakdown: s.breakdown };
}

/** CC Score chip: real score for members, Unlock for everyone else. */
export function ScoreChip({ ipo, compact = false }) {
  const { premium, go, openUnlock } = useApp();
  if (!premium.active) {
    return <button className="grade" onClick={(e) => { e.stopPropagation(); openUnlock(); }} aria-label={`Unlock CC Score for ${ipoName(ipo)}`}><Ic as={Lock} /> Unlock</button>;
  }
  const st = scoreState(ipo);
  return (
    <button className={cx("grade", st.kind === "ok" ? "pass" : "muted")} onClick={(e) => { e.stopPropagation(); go({ name: "detail", id: ipo.id, tab: 3 }); }}
      aria-label={`CC Score for ${ipoName(ipo)}`}>
      {st.kind === "ok" ? `${compact ? "" : "CC Score "}${st.score}/100` : st.text}
    </button>
  );
}

export function statusLine(i) {
  switch (i.status) {
    case "Open": return `Closes ${day(i.close)}${daysFromToday(i.close) === 0 ? " · today" : ""}`;
    case "Upcoming": return `Opens ${day(i.open)}`;
    case "Closed": return i.allotment ? `Allotment ${day(i.allotment)}` : `Closed ${day(i.close)}`;
    default: return `Listed ${day(i.listing)}`;
  }
}

/** The main IPO card (prototype: .card.issue). research=true adds the
 *  Market Demand / listing + CC Score strip used inside the IPOs tab. */
export function IpoCard({ ipo, research = false }) {
  const { go } = useApp();
  const d = subs(ipo);
  const lg = listingGain(ipo);
  const md = ipo.marketDemand;
  let tail;
  if (ipo.status === "Listed") tail = lg ? <Pill tone={lg.pct >= 0 ? "mint" : "rose"} icon={lg.pct >= 0 ? TrendingUp : TrendingDown}>{(lg.pct >= 0 ? "+" : "") + fmt(lg.pct, "% at listing")}</Pill> : <Pill tone="grey" icon={Clock}>Listing price pending</Pill>;
  else if (ipo.status === "Upcoming") tail = <span className="link">View details <Ic as={ChevronRight} /></span>;
  else tail = d.total != null ? <Pill tone={d.total >= 1 ? "mint" : "sand"} icon={Flame}>{times(d.total)} subscribed</Pill> : <Pill tone="grey" icon={Activity}>Awaiting bids</Pill>;
  return (
    <div className="card issue" role="link" tabIndex={0} onClick={() => go({ name: "detail", id: ipo.id })}
      onKeyDown={(e) => { if (e.key === "Enter") go({ name: "detail", id: ipo.id }); }}>
      <CompanyRow ipo={ipo} />
      <Tiles items={[
        { icon: Tag, label: "Price band", value: band(ipo) },
        { icon: Package, label: "Lot size", value: ipo.lot ? `${fmt(ipo.lot)} sh` : "—" },
        { icon: Wallet, label: "One lot", value: ru(lotValue(ipo)), tone: "mint" },
      ]} />
      <div className="between split subline">
        <span className="row muted"><Ic as={Calendar} />{statusLine(ipo)}</span>
        {tail}
      </div>
      {research ? (
        <div className="between study">
          {ipo.status === "Listed"
            ? <small>Listed at <b>{lg ? ru(lg.price) : "—"}</b></small>
            : <small className="row">Market Demand · unofficial {md ? <Pill tone={md.value >= 0 ? "mint" : "rose"} icon={md.value >= 0 ? TrendingUp : TrendingDown}>{(md.value >= 0 ? "+" : "−") + ru(Math.abs(md.value))}{md.pct != null ? ` (${fmt(Math.abs(md.pct), "%")})` : ""}</Pill> : <b>—</b>}</small>}
          <ScoreChip ipo={ipo} />
        </div>
      ) : null}
    </div>
  );
}

/** Big coloured Market Demand banner (never a tracker name or time). */
export function DemandBanner({ md, label = "Market Demand · unofficial" }) {
  const up = md.value >= 0;
  return (
    <div className={up ? "dm up" : "dm down"}>
      <span className="dm-ic"><Ic as={up ? TrendingUp : TrendingDown} /></span>
      <div className="grow">
        <small>{label}</small>
        <b className="dm-v">{up ? "+" : "−"}{ru(Math.abs(md.value))}</b>
      </div>
      {md.pct != null ? <span className="dm-pct">{up ? "▲" : "▼"} {fmt(Math.abs(md.pct), "%")}</span> : null}
    </div>
  );
}

/** Compact list row (watchlist, search, research lists). */
export function MiniRow({ ipo, detail, pill, onClick }) {
  const { go } = useApp();
  return (
    <button className="list" onClick={onClick || (() => go({ name: "detail", id: ipo.id }))}>
      <Logo ipo={ipo} small />
      <span className="grow"><b>{ipoName(ipo)}</b><small>{ipo.type === "SME" ? "SME" : "Mainboard"} · {ipo.status}{ipo.status === "Upcoming" && ipo.open ? ` · opens ${relDay(ipo.open)}` : ""}</small></span>
      {pill || null}
      {detail != null ? <b className="tail">{detail}</b> : null}
      <Ic as={ChevronRight} />
    </button>
  );
}
