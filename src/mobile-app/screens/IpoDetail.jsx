import React, { lazy, Suspense } from "react";
import { Layers, Briefcase, Columns2, FileText, Lock, ExternalLink, Percent, Check, X, Clock, Tag, Package, Wallet, Calculator, CalendarClock, CalendarX, Gift, RotateCcw, Landmark, Bell, TrendingUp, TrendingDown, Target, Coins, Ruler, PieChart, Sparkles, Split, Building2, Users, Info, ThumbsUp, AlertTriangle, BarChart3, Dices, IndianRupee, Award, ShieldCheck, Gauge, Scale, Activity, Banknote, Percent as Pct, Hash } from "lucide-react";
import { useApp } from "../context.js";
import { CompanyRow, scoreState, DemandBanner } from "../components/IpoCard.jsx";
import { Ic, Card, Pair, IPair, Head, Tiles, Pill, StatusPill, Between, Badge, Btn, Note, Strip, Seg, Disclaimer, Empty, ExtLink, SkeletonCards, Row } from "../components/ui.jsx";
import { band, fmt, ru, crore, times, lotValue, subs, listingGain, dayFull, daysFromToday, safeUrl, ipoName, num } from "../services/format.js";
import { listingStrength, LISTING_STRENGTH_TOTAL, LISTING_STRENGTH_YEARS } from "../../ipoCore.js";
import { supportsMultiPanCheck } from "../../seo.js";
import { allotmentChance, getRegistrarUrl } from "../../App.jsx";
import { AnchorBook } from "../../anchorBook.jsx";
import { SimilarPastIpos } from "../../similarPast.jsx";

const DocFinancials = lazy(() => import("../../components/ipo/DocFinancials.jsx"));
const TABS = ["Overview", "Subscription", "Financials", "CC Score", "Documents"];

export function DetailScreen() {
  const { data, route, go } = useApp();
  const ipo = data.ipos.find((i) => i.id === route.id) || data.ipos.find((i) => i.slug === route.id);
  const tab = Math.min(Math.max(route.tab || 0, 0), TABS.length - 1);
  if (!ipo) {
    if (!data.ready || data.loading) return <SkeletonCards n={2} />;
    return (
      <>
        <Empty title="IPO not in the current list" desc="The app shows upcoming IPOs within 30 days, open and closed IPOs, and IPOs listed in the last 7 days." />
        <Btn tone="light" onClick={() => go({ name: "ipos", status: 0 })}>Browse IPOs</Btn>
      </>
    );
  }
  const setTab = (t) => go({ name: "detail", id: ipo.id, tab: t }, { replace: true });
  return (
    <>
      <Card>
        <CompanyRow ipo={ipo} />
        <Tiles items={[
          { icon: Tag, label: "Price band", value: band(ipo) },
          { icon: Package, label: "Lot size", value: ipo.lot ? `${fmt(ipo.lot)} sh` : "—" },
          { icon: Wallet, label: "Min. investment", value: ru(lotValue(ipo)), tone: "mint" },
        ]} />
        <Between className="split">
          <StatusPill status={ipo.status} />
          <button className="link" onClick={() => go({ name: "calculator", id: ipo.id })}><Ic as={Calculator} /> Calculate profit</button>
        </Between>
      </Card>
      <Seg className="ribbon" label="IPO sections" items={TABS} value={tab} onChange={setTab} />
      {tab === 0 && <Overview ipo={ipo} />}
      {tab === 1 && <Subscription ipo={ipo} />}
      {tab === 2 && <Financials ipo={ipo} />}
      {tab === 3 && <Score ipo={ipo} />}
      {tab === 4 && <Documents ipo={ipo} />}
      <Disclaimer />
    </>
  );
}

function Timeline({ ipo }) {
  const rows = [["Bidding opens", ipo.open, CalendarClock], ["Bidding closes", ipo.close, CalendarX], ["Allotment", ipo.allotment, Gift], ["Refunds", ipo.refund, RotateCcw], ["Shares in demat", ipo.demat, Landmark], ["Listing", ipo.listing, Bell]];
  return (
    <Card>
      <Head icon={CalendarClock} title="IPO timeline" />
      <div className="tline">
        {rows.map(([t, d, icon]) => {
          const done = d && daysFromToday(d) < 0;
          const today = d && daysFromToday(d) === 0;
          return (
            <div key={t} className={`tl ${done ? "done" : ""} ${today ? "now" : ""}`}>
              <span className="tl-ic"><Ic as={done ? Check : icon} /></span>
              <span className="grow">{t}</span>
              <b>{d ? dayFull(d) : "To be announced"}</b>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function DemandBox({ ipo }) {
  const md = ipo.marketDemand;
  return (
    <Card>
      <Head icon={TrendingUp} tone="mint" title="Market Demand · unofficial" />
      {md ? (
        <>
          <DemandBanner md={md} label="Per share" />
          <Tiles items={[
            { icon: Target, label: "Est. listing", value: ru(md.estListing), tone: "violet" },
            { icon: Wallet, label: "Est. profit / lot", value: ru(md.lotProfit), tone: md.lotProfit != null && md.lotProfit < 0 ? "rose" : "mint" },
            { icon: Tag, label: "Issue price", value: ru(ipo.priceMax) },
          ]} />
        </>
      ) : <Note>No current estimate available.</Note>}
      <Note>Unofficial, collected from public trackers. Not set or checked by any exchange, not a reliable guide to listing price, and can change or disappear. Never pay or trade based on it.</Note>
    </Card>
  );
}

function ListingBox({ ipo }) {
  const lg = listingGain(ipo);
  return (
    <Card>
      <Head icon={Bell} tone="violet" title="Listing performance" />
      {lg ? (
        <>
          <DemandBanner md={{ value: lg.price - ipo.priceMax, pct: lg.pct }} label="Listing gain per share" />
          <Tiles items={[
            { icon: Tag, label: "Issue price", value: ru(ipo.priceMax) },
            { icon: Bell, label: "Listing price", value: ru(lg.price), tone: "violet" },
            { icon: Wallet, label: "Per lot", value: ru(lg.perLot), tone: lg.perLot < 0 ? "rose" : "mint" },
          ]} />
        </>
      ) : <Note>Listing price will appear after the shares start trading.</Note>}
    </Card>
  );
}

function Overview({ ipo }) {
  const { go, my, toast } = useApp();
  const tracked = my.ids.includes(ipo.id);
  const multi = supportsMultiPanCheck(ipo);
  const alloc = ipo.allocation && typeof ipo.allocation === "object" ? Object.entries(ipo.allocation).filter(([, v]) => num(v) != null) : [];
  return (
    <>
      <Timeline ipo={ipo} />
      {ipo.status === "Listed" ? <ListingBox ipo={ipo} /> : <DemandBox ipo={ipo} />}
      <Card>
        <Head icon={Info} title="Issue details" />
        <div>
          <IPair icon={Tag} k="Price band" v={band(ipo)} />
          <IPair icon={Coins} k="Face value" v={ipo.faceValue != null ? ru(ipo.faceValue) : "—"} />
          <IPair icon={Package} k="Lot size" v={ipo.lot ? `${fmt(ipo.lot)} shares` : "—"} />
          <IPair icon={Wallet} k="Minimum investment" v={ru(lotValue(ipo))} />
          <IPair icon={PieChart} k="Issue size" v={crore(ipo.issueSize)} />
          <IPair icon={Sparkles} k="Fresh issue" v={crore(ipo.freshIssue)} />
          <IPair icon={Split} k="Offer for sale" v={crore(ipo.ofs)} />
          <IPair icon={Building2} k="Exchange" v={ipo.exchange || "—"} />
          <IPair icon={Briefcase} k="Lead manager" v={ipo.leadManager || "—"} />
        </div>
      </Card>
      {alloc.length ? (
        <Card>
          <Head icon={Users} tone="violet" title="Reserved for" />
          <div>{alloc.map(([k, v], n) => (
            <div key={k} className="barrow">
              <Pair k={k.toUpperCase() === "NII" ? "NII / HNI" : k.length <= 4 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1)} v={fmt(v, "%")} />
              <div className={`barplot c${n % 5}`}><div style={{ width: `${Math.min(100, num(v))}%` }} /></div>
            </div>
          ))}</div>
        </Card>
      ) : null}
      {ipo.about ? <Card><Head icon={Building2} title="About the company" /><Note>{ipo.about}</Note></Card> : null}
      {ipo.strengths?.length || ipo.risks?.length ? (
        <Card>
          {ipo.strengths?.length ? <><Head icon={ThumbsUp} tone="mint" title="Strengths" />{ipo.strengths.slice(0, 4).map((s, n) => <Row key={n} className="bullet ok"><Ic as={Check} /><small>{s}</small></Row>)}</> : null}
          {ipo.risks?.length ? <><Head icon={AlertTriangle} tone="rose" title="Risks" />{ipo.risks.slice(0, 3).map((s, n) => <Row key={n} className="bullet bad"><Ic as={X} /><small>{s}</small></Row>)}</> : null}
        </Card>
      ) : null}
      <Card>
        <Head icon={Gift} tone="sand" title="Allotment" />
        <IPair icon={Landmark} k="Registrar" v={ipo.registrar || "—"} />
        {multi
          ? <Btn icon={Layers} onClick={() => go("allotment")}>Check allotment for all PANs</Btn>
          : getRegistrarUrl(ipo.registrar) ? <ExtLink href={getRegistrarUrl(ipo.registrar)}>Check on registrar's site</ExtLink> : null}
      </Card>
      <Btn icon={Briefcase} tone="light" onClick={() => { my.toggle(ipo.id); toast(tracked ? "Removed from My IPOs" : "Added to My IPOs"); }}>{tracked ? "Tracked in My IPOs" : "Track in My IPOs"}</Btn>
      <Btn icon={Columns2} tone="light" onClick={() => go({ name: "compare", id: ipo.id })}>Compare with another IPO</Btn>
    </>
  );
}

function Subscription({ ipo }) {
  const d = subs(ipo);
  const rows = [["QIB", d.qib], ["NII / HNI", d.nii], ["sNII (₹2–10 lakh)", d.snii], ["bNII (above ₹10 lakh)", d.bnii], ["Retail", d.retail], ["Employee", d.employee], ["Total", d.total]].filter(([, v]) => v != null);
  const max = Math.max(1, ...rows.map(([, v]) => v));
  const odds = [["Retail", d.retail], ["sNII", d.snii], ["bNII", d.bnii]].map(([k, v]) => [k, allotmentChance(ipo, k, v)]).filter(([, c]) => c);
  return (
    <>
      {ipo.status === "Upcoming" ? <Strip>Bidding opens {dayFull(ipo.open)}. Subscription figures appear once bidding starts.</Strip> : rows.length ? (
        <Card>
          <Head icon={BarChart3} title="Subscription">{d.total != null ? <Pill tone={d.total >= 1 ? "mint" : "sand"} icon={Activity}>{times(d.total)} overall</Pill> : null}</Head>
          <div>
            {rows.map(([k, v], n) => (
              <div key={k} className={k === "Total" ? "barrow total" : "barrow"}>
                <Pair k={k} v={times(v)} />
                <div className={`barplot c${k === "Total" ? "t" : n % 5}`}><div style={{ width: `${Math.min(100, (100 * v) / max)}%` }} /></div>
              </div>
            ))}
          </div>
          <Note>Bids collected by exchanges, updated every few minutes while bidding is open. Shown as times subscribed.</Note>
        </Card>
      ) : <Strip>Subscription figures are not available yet.</Strip>}
      {odds.length ? (
        <Card>
          <Head icon={Dices} tone="violet" title="Chance of allotment" />
          <div>{odds.map(([k, c]) => <IPair key={k} icon={Users} k={k} v={c.text} />)}</div>
          <Note>{odds[0][1].final ? "From the official basis of allotment." : "Estimated from live bids. Exact after the basis of allotment."}</Note>
        </Card>
      ) : null}
      <div className="embed"><AnchorBook ipo={ipo} full /></div>
    </>
  );
}

function Financials({ ipo }) {
  const f = ipo.fin;
  return (
    <>
      {ipo.finDoc ? (
        <div className="embed"><Suspense fallback={<SkeletonCards n={1} />}><DocFinancials ipo={ipo} /></Suspense></div>
      ) : f ? (
        <Card>
          <Head icon={IndianRupee} tone="mint" title="Financials" />
          <Note>{ipo.finMeta?.fy ? `${ipo.finMeta.fy} · ` : ""}₹ crore · from the offer document</Note>
          <Tiles items={[
            { icon: BarChart3, label: "Revenue", value: fmt(f.revenue) },
            { icon: Banknote, label: "Profit after tax", value: fmt(f.pat), tone: num(f.pat) < 0 ? "rose" : "mint" },
            { icon: Gauge, label: "ROE", value: fmt(f.roe, "%"), tone: "violet" },
          ]} />
          <div>
            <IPair icon={ShieldCheck} k="Net worth" v={fmt(f.netWorth)} />
            <IPair icon={Scale} k="Borrowings" v={fmt(f.debt)} />
            <IPair icon={Hash} k="EPS (₹)" v={fmt(f.eps)} />
            <IPair icon={Pct} k="P/E at upper band" v={fmt(f.pe, "×")} />
          </div>
        </Card>
      ) : <Empty icon={Clock} title="Verified financials unavailable" desc="Figures appear once they are checked against the offer document." />}
      <Documents ipo={ipo} />
    </>
  );
}

function Score({ ipo }) {
  const { premium, openUnlock, go } = useApp();
  if (!premium.active) {
    return (
      <>
        <Card>
          <Row><span className="tile mint"><Ic as={Lock} /></span><div className="grow"><h3>Calm Capital Score</h3><Badge tone="mint">Premium</Badge></div></Row>
          <Note>Score out of 100, the 3-test breakdown, listing strength and score comparison are for Premium members.</Note>
          <div className="lockpeek" aria-hidden="true"><span>??</span><small>/ 100</small></div>
          <Btn icon={Lock} tone="green" onClick={openUnlock}>Unlock CC Score</Btn>
        </Card>
        {ipo.type === "Mainboard" ? <Card><Row><span className="tile"><Ic as={Lock} /></span><div className="grow"><h3>Similar past IPOs</h3><Note>Up to five past IPOs with a similar profile · Premium</Note></div></Row></Card> : null}
      </>
    );
  }
  const st = scoreState(ipo);
  const ls = listingStrength(ipo);
  const b = st.breakdown;
  return (
    <>
      {st.kind === "ok" ? (
        <Card>
          <Head icon={ShieldCheck} title="Calm Capital Score"><Pill tone={st.final ? "mint" : "blue"} icon={st.final ? Check : Clock}>{st.final ? "Final" : "Provisional"}</Pill></Head>
          <div className="ring-wrap">
            <div className={`ring ${st.score >= 67 ? "hi" : st.score >= 34 ? "mid" : "lo"}`} style={{ "--p": st.score }}><b>{st.score}</b><small>/ 100</small></div>
          </div>
          {!st.final ? <Note>Provisional · final after QIB bids, last day 3:00 PM IST.</Note> : null}
          <div className="tests">
            <Test icon={Users} name="NII & retail demand" state={b.demandPassed ? "pass" : b.demandNii == null ? "pending" : "fail"} sub={`NII ${b.demandNii ?? "—"}× (needs 25×) · Retail ${b.demandRetail ?? "—"}× (needs 10×)`} />
            <Test icon={IndianRupee} name="Financial strength" state={b.finPassed ? "pass" : b.finPending ? "pending" : "fail"} sub={b.finReason} />
            <Test icon={Building2} name="QIB demand" state={b.qibPassed ? "pass" : "fail"} sub={`QIB ${b.qibVal}× (needs 50×)`} />
          </div>
        </Card>
      ) : <Strip>{st.text === "Pending" ? "Score pending: bidding has not started." : "Score appears once subscription figures are in."}</Strip>}
      <Card>
        <Head icon={Award} tone="sand" title="Listing strength" />
        {ls.status === "ok"
          ? <><div className="score">{ls.pct}%</div><div className="barplot ct"><div style={{ width: `${ls.pct}%` }} /></div><Note>Of {ls.n} past NSE mainboard IPOs that passed {ls.passed} of 3 tests, {ls.pct}% closed listing day at least 5% above the issue price ({LISTING_STRENGTH_TOTAL} IPOs, {LISTING_STRENGTH_YEARS}). Past data, not a guarantee.</Note></>
          : <Note>{ls.reason}.</Note>}
      </Card>
      {ipo.type === "Mainboard" ? <div className="embed"><SimilarPastIpos ipo={ipo} full /></div> : null}
      <Btn icon={Columns2} tone="light" onClick={() => go({ name: "compare", id: ipo.id })}>Compare scores</Btn>
      <Note>The CC Score reflects past data and public figures. It is not a guarantee or a recommendation.</Note>
    </>
  );
}

function Test({ icon, name, state, sub }) {
  const t = { pass: ["mint", Check, "Passed"], fail: ["rose", X, "Below threshold"], pending: ["grey", Clock, "Pending"] }[state];
  return (
    <div className="test">
      <span className={`tile sm ${t[0]}`}><Ic as={icon} /></span>
      <span className="grow"><b>{name}</b>{sub ? <small>{sub}</small> : null}</span>
      <Pill tone={t[0]} icon={t[1]}>{t[2]}</Pill>
    </div>
  );
}

function Documents({ ipo }) {
  const docs = [["RHP", ipo.rhp], ["DRHP", ipo.drhp]].map(([k, u]) => [k, safeUrl(u)]).filter(([, u]) => u);
  return (
    <Card>
      <Head icon={FileText} title="Offer documents" />
      {docs.length ? docs.map(([k, u]) => <ExtLink key={k} href={u} icon={FileText}>{k} · {new URL(u).hostname.replace(/^www\./, "")}</ExtLink>) : <Note>Offer documents are not available yet.</Note>}
      <p className="ext"><Ic as={ExternalLink} /> Opens the official filing</p>
    </Card>
  );
}


