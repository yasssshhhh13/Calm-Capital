import React, { lazy, Suspense, useMemo, useState } from "react";
import { Award, PieChart, BarChart3, FileText, Globe, Percent, Columns2, Users, CreditCard, Bookmark, Calendar, Briefcase, Bell, Star, Search, ExternalLink, Layers, Shield, Inbox, TrendingUp, Landmark, Building2, User, CalendarClock, CalendarX, Gift, Check, MoreHorizontal } from "lucide-react";
import { useApp } from "../context.js";
import { IpoCard, MiniRow } from "../components/IpoCard.jsx";
import { Ic, Card, Group, Seg, Section, ListRow, Empty, Btn, Note, Strip, Disclaimer, ExtLink, SkeletonCards, Badge, Between, Row, Tiles, Pill } from "../components/ui.jsx";
import { BOARDS, boardIndex, times, fmt, subs, day, dayFull, istToday, ru, price, safeUrl } from "../services/format.js";
import { sortIposLogically } from "../../App.jsx";


// Owner-approved grid: these five rows, in this order.
const PRIMARY = [
  ["score", Award, "CC Score", "mint", "Scores out of 100"], ["subscriptions", PieChart, "Subscriptions", "", "Live bid counts"],
  ["financials", BarChart3, "Financials", "sand", "Profit, revenue, ROE"], ["docs", FileText, "DRHP / RHP", "violet", "Offer documents"],
  ["forex", Globe, "Forex", "", "Calendar, news, journal"], ["calculator", Percent, "Profit calculator", "rose", "Gains per lot"],
  ["compare", Columns2, "IPO comparison", "mint", "Side by side"], ["creators", Users, "Creators", "sand", "Partner programme"],
  ["demat", CreditCard, "Demat", "violet", "Open an account"], ["watchlist", Bookmark, "Watchlist", "", "Saved IPOs"],
];
const MORE = [
  ["calendar", Calendar, "IPO calendar", ""], ["my", Briefcase, "My IPOs", "sand"], ["alerts", Bell, "Alerts", "rose"], ["premium", Star, "Premium", "mint"],
  ["allotment", Layers, "IPO allotment", "violet"], ["vault", Shield, "Family PAN Vault", ""], ["demand", TrendingUp, "Market Demand", "mint"], ["registrars", Landmark, "Registrars", "sand"],
];

export function ToolsScreen() {
  const { go } = useApp();
  const open = (k) => (k === "score" ? go({ name: "ipos", status: 4 }) : go(k));
  return (
    <>
      <div className="toolgrid">
        {PRIMARY.map(([k, icon, t, tone, sub]) => (
          <button key={k} className={`card tool ${tone}`} onClick={() => open(k)}><span className={`tile ${tone}`}><Ic as={icon} /></span><span>{t}<small>{sub}</small></span></button>
        ))}
      </div>
      <Section icon={MoreHorizontal} title="More" />
      <Group>{MORE.map(([k, icon, t, tone]) => <ListRow key={k} icon={icon} tone={tone} title={t} onClick={() => go(k)} />)}</Group>
    </>
  );
}

/** Subscriptions / Financials / DRHP-RHP lists (website tabs, mobile layout). */
export function ResearchScreen({ kind }) {
  const { data, go } = useApp();
  const [board, setBoard] = useState(0);
  const list = useMemo(() => {
    let l = data.ipos.filter((i) => !board || boardIndex(i) === board);
    if (kind === "subscriptions") l = l.filter((i) => i.status !== "Upcoming");
    return sortIposLogically(l);
  }, [data.ipos, board, kind]);
  const tab = kind === "subscriptions" ? 1 : kind === "financials" ? 2 : 4;
  return (
    <>
      {kind === "financials" ? <Strip>Profit after tax, latest full year from the offer document · ₹ crore. Only verified figures are shown.</Strip> : null}
      {kind === "subscriptions" ? <Strip>Times subscribed by investor category. Updated every few minutes while bidding is open.</Strip> : null}
      <Seg className="ribbon" label="Board" items={BOARDS} value={board} onChange={setBoard} />
      {!data.ready ? <SkeletonCards n={3} /> : !list.length ? <Empty title="No matching issues" /> : kind === "subscriptions" ? list.map((i) => {
        const d = subs(i);
        return (
          <Card key={i.id} className="issue" onClick={() => go({ name: "detail", id: i.id, tab })}>
            <MiniRowStatic ipo={i} detail={d.total != null ? <Pill tone={d.total >= 1 ? "mint" : "sand"} icon={TrendingUp}>{times(d.total)}</Pill> : "—"} />
            <Tiles items={[
              { icon: Building2, label: "QIB", value: times(d.qib) },
              { icon: Users, label: "NII", value: times(d.nii), tone: "violet" },
              { icon: User, label: "Retail", value: times(d.retail), tone: "mint" },
            ]} />
          </Card>
        );
      }) : (
        <Group>
          {list.map((i) => kind === "financials"
            ? <MiniRow key={i.id} ipo={i} detail={i.fin?.pat != null ? fmt(i.fin.pat, " cr") : "—"} onClick={() => go({ name: "detail", id: i.id, tab })} />
            : <MiniRow key={i.id} ipo={i} detail={[i.rhp && safeUrl(i.rhp) ? "RHP" : null, i.drhp && safeUrl(i.drhp) ? "DRHP" : null].filter(Boolean).join(" · ") || "—"} onClick={() => go({ name: "detail", id: i.id, tab })} />)}
        </Group>
      )}
      <Disclaimer />
    </>
  );
}
function MiniRowStatic({ ipo, detail }) {
  return <div className="list" style={{ padding: 0, minHeight: 0 }}><span className="grow"><b>{ipo.displayName || ipo.company}</b><small>{ipo.type === "SME" ? "SME" : "Mainboard"} · {ipo.status}</small></span><b className="tail">{detail}</b></div>;
}

const EVENTS = ["Opens", "Closes", "Allotment", "Lists"];
export function CalendarScreen() {
  const { data, go } = useApp();
  const [f, setF] = useState(0);
  const today = istToday();
  const events = data.ipos.flatMap((i) => [i.open, i.close, i.allotment, i.listing].map((d, j) => ({ i, d: d ? String(d).slice(0, 10) : "", j })))
    .filter((e) => e.d && e.d >= today && (!f || (f === 1 ? e.j < 2 : e.j === f)))
    .sort((a, b) => a.d.localeCompare(b.d) || a.j - b.j);
  const byDay = events.reduce((m, e) => { (m[e.d] = m[e.d] || []).push(e); return m; }, {});
  return (
    <>
      <Seg items={["All", "Bidding", "Allotment", "Listing"]} value={f} onChange={setF} label="Event type" />
      {!data.ready ? <SkeletonCards n={2} /> : Object.keys(byDay).length ? Object.entries(byDay).map(([d, es]) => (
        <div key={d}>
          <Section icon={Calendar} tone={d === today ? "mint" : ""} title={d === today ? `Today · ${day(d)}` : dayFull(d)} />
          <div style={{ marginTop: 10 }}><Group>{es.map(({ i, j }) => (
            <button key={i.id + j} className="list" onClick={() => go({ name: "detail", id: i.id })}>
              <span className={`tile ${["mint", "rose", "sand", "violet"][j]}`}><Ic as={[CalendarClock, CalendarX, Gift, Bell][j]} /></span>
              <span className="grow"><b>{i.displayName || i.company}</b><small>{i.type === "SME" ? "SME" : "Mainboard"}</small></span>
              <Badge tone={j < 2 ? "mint" : j === 2 ? "sand" : "blue"}>{EVENTS[j]}</Badge>
            </button>
          ))}</Group></div>
        </div>
      )) : <Empty icon={Calendar} title="No upcoming dates" desc="Choose another event type." />}
    </>
  );
}

export function ListScreen({ kind }) {
  const { data, go, watchlist, my } = useApp();
  const ids = kind === "watchlist" ? watchlist.ids : my.ids;
  const items = ids.map((id) => data.ipos.find((i) => i.id === id)).filter(Boolean);
  const hidden = ids.length - items.length;
  return (
    <>
      {kind === "my" ? <Strip>Track IPOs you applied for. Saved on this device. New in the app.</Strip> : null}
      {!data.ready ? <SkeletonCards n={2} /> : items.length ? items.map((i) => <IpoCard key={i.id} ipo={i} research />) : (
        <Empty icon={kind === "watchlist" ? Bookmark : Briefcase} title="Your list is empty" desc={kind === "watchlist" ? "Tap the bookmark on any IPO to save it here." : "Open an IPO and tap Track in My IPOs."} />
      )}
      {hidden > 0 ? <Note>{hidden} saved {hidden === 1 ? "IPO is" : "IPOs are"} no longer in the current list (listed more than 7 days ago).</Note> : null}
      <Btn icon={Search} tone="light" onClick={() => go({ name: "ipos", status: 0 })}>Browse IPOs</Btn>
      {kind === "my" ? <Btn icon={Layers} tone="light" onClick={() => go("allotment")}>Check allotment</Btn> : <Btn icon={Bell} tone="light" onClick={() => go("alerts")}>Alerts</Btn>}
    </>
  );
}

const BROKERS = [
  ["Upstox", "Best for IPOs, fast investing & trading", ["₹0 brokerage on mutual funds & IPOs", "Quick UPI-based IPO applications", "Free demat account opening*", "Advanced TradingView charts"], "https://upstox.onelink.me/0H1s/65BZGJ"],
  ["Angel One", "India's leading full-service digital broker", ["Free demat account opening*", "Easy IPO applications with UPI", "Research tools & ARQ Prime recommendations", "Invest in stocks, IPOs & mutual funds"], "https://angel-one.onelink.me/Wjgr/rto3bsne"],
];
export function DematScreen() {
  return (
    <>
      <Note>You need a demat account to apply for IPOs. Open one with a broker partner.</Note>
      {BROKERS.map(([n, tag, feats, url]) => (
        <Card key={n}>
          <Row><span className="tile"><Ic as={CreditCard} /></span><div className="grow"><h3>{n}</h3><Note>{tag}</Note></div></Row>
          <div>{feats.map((f) => <Row key={f} className="bullet ok"><Ic as={Check} /><small>{f}</small></Row>)}</div>
          <ExtLink href={url} tone="">Open {n} account</ExtLink>
        </Card>
      ))}
      <Note>*Demat account opening fees, maintenance charges and brokerage rates are subject to change based on each broker's terms, pricing schedules and active offers. Please read all scheme details carefully before opening an account.</Note>
    </>
  );
}

/** Creator programme in the app: information only. The dashboard (earnings,
 *  codes and links) stays on the website — no purchase content in the app. */
export function CreatorsScreen() {
  return (
    <>
      <Card>
        <Row><span className="tile sand"><Ic as={Users} /></span><div className="grow"><h3>Calm Capital Creators</h3><Note>For finance creators and educators</Note></div></Row>
        <Note>Creators share Calm Capital's IPO research with their audience. The creator dashboard is available on the Calm Capital website.</Note>
      </Card>
      <Disclaimer />
    </>
  );
}

export function SearchScreen() {
  const { data } = useApp();
  const [q, setQ] = useState("");
  const t = q.toLowerCase().trim();
  const list = t ? data.ipos.filter((i) => `${i.company} ${i.displayName} ${i.sector || ""} ${i.registrar || ""} ${i.symbol || ""}`.toLowerCase().includes(t)) : data.ipos;
  return (
    <>
      <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by company, sector or registrar" aria-label="Search IPOs" style={{ marginTop: 0 }} />
      {list.length ? <Group>{list.map((i) => <MiniRow key={i.id} ipo={i} detail={ru(price(i))} />)}</Group> : <Empty icon={Inbox} title="No matching IPOs" desc="Try another company, sector or registrar." />}
    </>
  );
}

