import React from "react";
import { PieChart, BarChart3, LayoutGrid, Globe, Award, Layers, Bookmark, Flame, Gift, Star, Compass, Rocket } from "lucide-react";
import { useApp } from "../context.js";
import { IpoCard, MiniRow } from "../components/IpoCard.jsx";
import { Ic, Section, Empty, Group, ListRow, Disclaimer, SkeletonCards, Btn, Pill, art } from "../components/ui.jsx";
import { STATUS, ru, price, day, daysFromToday } from "../services/format.js";
import { isInAllotmentWindow } from "../../seo.js";

const ACCENT = ["#1ae3a1", "#f9bf68", "#8ccaff", "#beaffd"];

export function HomeScreen() {
  const { data, refresh, go, watchlist } = useApp();
  const { ipos, ready, error } = data;
  const count = (s) => ipos.filter((i) => i.status === s).length;
  const open = ipos.filter((i) => i.status === "Open");
  const upcoming = ipos.filter((i) => i.status === "Upcoming");
  const lead = open.length ? { s: 0, list: open } : { s: 1, list: upcoming };
  // Closed issues in their allotment window (same rule as the website's allotment pages).
  const allotting = ipos.filter((i) => i.status === "Closed" && isInAllotmentWindow(i));
  const saved = watchlist.ids.map((id) => ipos.find((i) => i.id === id)).filter(Boolean);

  return (
    <>
      <div className="hero">
        {art}
        <div className="cap">Indian markets</div>
        <h1>IPO overview</h1>
        <div className="counts">
          {STATUS.map((s, j) => (
            <button key={s} onClick={() => go({ name: "ipos", status: j })} aria-label={`${count(s)} ${s} IPOs`}>
              <b style={{ "--accent": ACCENT[j] }}>{ready ? count(s) : "–"}</b>{s}
            </button>
          ))}
        </div>
      </div>

      <div className="quick">
        <button onClick={() => go("subscriptions")}><span className="tile"><Ic as={PieChart} /></span>Subscriptions</button>
        <button onClick={() => go("financials")}><span className="tile sand"><Ic as={BarChart3} /></span>Financials</button>
        <button onClick={() => go({ name: "ipos", status: 4 })}><span className="tile mint"><Ic as={Award} /></span>CC Score</button>
        <button onClick={() => go("tools")}><span className="tile violet"><Ic as={LayoutGrid} /></span>All tools</button>
      </div>

      {!ready ? <SkeletonCards n={2} /> : error && !ipos.length ? (
        <Empty title="Unable to load IPOs" desc="Check your connection and try again."><Btn tone="light" onClick={refresh}>Try again</Btn></Empty>
      ) : (
        <>
          <Section icon={lead.s ? Rocket : Flame} tone={lead.s ? "" : "mint"} title={`${STATUS[lead.s]} IPOs`} action={() => go({ name: "ipos", status: lead.s })} />
          {lead.list.length ? lead.list.slice(0, 3).map((i) => <IpoCard key={i.id} ipo={i} />) : <Empty title="No current issues" desc="New IPOs appear here as soon as they are announced." />}
          {allotting.length ? (
            <>
              <Section icon={Gift} tone="sand" title="Allotment this week" action={() => go("allotment")} actionLabel="Check" />
              <Group>{allotting.slice(0, 4).map((i) => {
                const n = i.allotment ? daysFromToday(i.allotment) : null;
                return <MiniRow key={i.id} ipo={i} pill={i.allotment ? <Pill tone={n === 0 ? "mint" : n < 0 ? "violet" : "sand"} icon={Gift}>{n === 0 ? "Today" : n < 0 ? "Out" : day(i.allotment)}</Pill> : null} />;
              })}</Group>
            </>
          ) : null}
        </>
      )}

      <Section icon={Star} tone="violet" title="Your watchlist" action={saved.length ? () => go("watchlist") : null} />
      {saved.length
        ? <Group>{saved.slice(0, 5).map((i) => <MiniRow key={i.id} ipo={i} detail={ru(price(i))} />)}</Group>
        : <Empty icon={Bookmark} title="No saved IPOs" desc="Tap a bookmark to save an IPO." />}

      <Section icon={Compass} title="Explore more" />
      <Group>
        <ListRow icon={Layers} title="Family Multi-PAN allotment" desc="Check every PAN in one tap" onClick={() => go("allotment")} />
        <ListRow icon={Globe} tone="mint" title="Global Forex Hub" desc="Calendar, news, journal and lot size" onClick={() => go("forex")} />
        <ListRow icon={Award} tone="sand" title="Calm Capital Premium" desc="Research and member benefits" onClick={() => go("premium")} />
      </Group>
      <Disclaimer />
    </>
  );
}
