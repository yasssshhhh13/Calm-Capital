import React, { useEffect, useMemo, useState } from "react";
import { Shield, Layers, Plus, Pencil, Trash2, Eye, EyeOff, ExternalLink, RefreshCw, LogIn, UserPlus, Users, Gift, Landmark, Bell, Check, X, Clock, MinusCircle, CalendarClock, History, User } from "lucide-react";
import { useApp } from "../context.js";
import { CompanyRow } from "../components/IpoCard.jsx";
import { Ic, Card, Group, Pair, IPair, Pill, Between, Btn, Note, Strip, Seg, Section, Empty, ExtLink, ListRow, Disclaimer, Sheet, SkeletonCards, art } from "../components/ui.jsx";
import { BOARDS, boardIndex, dayFull, istToday, ru, ipoName, daysFromToday } from "../services/format.js";
import { useFamilyPans, useFamilyAllotments, getRegistrarUrl, listingProfitLossPerLot } from "../../App.jsx";
import { supportsMultiPanCheck } from "../../seo.js";
import { getFirebaseIdToken } from "../../firebase.js";

const LABELS = ["Self", "Spouse", "Father", "Mother", "Brother", "Sister", "Child"];
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const maskPan = (p) => (p && p.length === 10 ? `${p.slice(0, 2)}XXXXX${p.slice(7)}` : "••••••••••");
const REGISTRARS = [
  ["MUFG Intime (Link Intime)", "MUFG Intime"], ["KFin Technologies", "KFin"], ["Bigshare Services", "Bigshare"],
  ["Skyline Financial", "Skyline"], ["Cameo Corporate", "Cameo"], ["Maashitla Securities", "Maashitla"],
  ["Purva Sharegistry", "Purva"], ["Adroit Corporate", "Adroit"], ["Beetal Financial", "Beetal"],
];

/** Same grouping as the website's allotment tab. */
function groupAllotments(ipos, board) {
  const today = istToday();
  const out = { today: [], upcoming: [], recent: [] };
  for (const ipo of ipos) {
    if (!ipo.allotment || (board && boardIndex(ipo) !== board)) continue;
    if (ipo.allotment === today) out.today.push(ipo);
    else if (ipo.allotment > today) out.upcoming.push(ipo);
    else if (!ipo.listing || (Date.now() - Date.parse(ipo.listing + "T00:00:00+05:30")) / 864e5 <= 10) out.recent.push(ipo);
  }
  out.today.sort((a, b) => String(a.company).localeCompare(String(b.company)));
  out.upcoming.sort((a, b) => a.allotment.localeCompare(b.allotment));
  out.recent.sort((a, b) => b.allotment.localeCompare(a.allotment));
  return out;
}

export function AllotmentScreen() {
  const { data, go, setSheet } = useApp();
  const fam = useFamilyPans();
  const [board, setBoard] = useState(0);
  const g = useMemo(() => groupAllotments(data.ipos, board), [data.ipos, board]);
  const card = (ipo) => (
    <Card key={ipo.id}>
      <CompanyRow ipo={ipo} />
      <AllotPill ipo={ipo} />
      <div>
        <IPair icon={Gift} k="Allotment" v={dayFull(ipo.allotment)} />
        <IPair icon={Landmark} k="Registrar" v={ipo.registrar || "—"} />
        {ipo.listing ? <IPair icon={Bell} k="Listing" v={dayFull(ipo.listing)} /> : null}
      </div>
      {supportsMultiPanCheck(ipo)
        ? <Btn icon={Layers} tone="light" onClick={() => setSheet({ kind: "custom", title: ipoName(ipo), body: <CheckPanel ipo={ipo} /> })}>Check Multi-PAN</Btn>
        : getRegistrarUrl(ipo.registrar) ? <ExtLink href={getRegistrarUrl(ipo.registrar)}>Check on registrar's site</ExtLink> : <ExtLink href="https://www.bseindia.com/investors/appli_check.aspx">Check on BSE</ExtLink>}
    </Card>
  );
  return (
    <>
      <div className="hero">
        {art}
        <div className="cap">Family Multi-PAN</div>
        <h1>{fam.pans.length} {fam.pans.length === 1 ? "profile" : "profiles"}</h1>
        <small>Check allotment for every saved PAN in one tap</small>
        <div style={{ marginTop: 17 }}><Btn icon={Shield} tone="green" onClick={() => go("vault")}>Manage Family Vault</Btn></div>
      </div>
      <Seg className="ribbon" label="Board" items={BOARDS} value={board} onChange={setBoard} />
      {!data.ready ? <SkeletonCards n={2} /> : (
        <>
          {g.today.length ? <><Section icon={Gift} tone="mint" title="Today's allotments" action={() => go("registrars")} actionLabel="Registrars" />{g.today.map(card)}</> : null}
          {g.upcoming.length ? <><Section icon={CalendarClock} title="Upcoming allotments" action={g.today.length ? null : () => go("registrars")} actionLabel="Registrars" />{g.upcoming.map(card)}</> : null}
          <Section icon={History} tone="violet" title="Recent allotments" action={g.today.length || g.upcoming.length ? null : () => go("registrars")} actionLabel="Registrars" />
          {g.recent.length ? g.recent.map(card) : <Empty title="No recent allotments" desc="Allotments appear here after bidding closes." />}
        </>
      )}
      <Note>Multi-PAN checks query the registrar's public status page for each saved PAN. Results are kept on this device{fam.pans.length ? " and your account" : ""}.</Note>
      <Disclaimer />
    </>
  );
}

function AllotPill({ ipo }) {
  const n = daysFromToday(ipo.allotment);
  if (n === 0) return <Pill tone="mint" dot live>Allotment today</Pill>;
  if (n > 0) return <Pill tone="sand" icon={Clock}>{n === 1 ? "Allotment tomorrow" : `Allotment in ${n} days`}</Pill>;
  return <Pill tone="violet" icon={Check}>Allotment out</Pill>;
}

const OUTCOME = {
  Allotted: ["mint", Check], "Not Allotted": ["rose", X], "Not Applied": ["grey", MinusCircle], "Not Checked": ["blue", Clock],
};

/** Multi-PAN check for one IPO: same request and storage as the website. */
function CheckPanel({ ipo }) {
  const { go, setSheet } = useApp();
  const fam = useFamilyPans();
  const allot = useFamilyAllotments();
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState(null);
  const [cap, setCap] = useState({ image: "", token: "", answer: "", loading: false });
  const isBigshare = /bigshare/i.test(ipo.registrar || "");
  const pans = fam.pans;

  const loadCaptcha = async () => {
    setCap((c) => ({ ...c, loading: true }));
    try {
      const r = await fetch("/api/check-allotment?registrar=bigshare");
      const d = await r.json();
      setCap({ image: d.image || "", token: d.token || "", answer: "", loading: false });
    } catch { setCap((c) => ({ ...c, loading: false })); }
  };
  useEffect(() => { if (isBigshare && pans.length) loadCaptcha(); /* eslint-disable-next-line */ }, [isBigshare]);

  const run = async () => {
    if (!pans.length) return;
    if (isBigshare && !cap.answer.trim()) { setMsg({ tone: "warn", text: "Enter the registrar's captcha code first." }); return; }
    setChecking(true); setMsg(null);
    try {
      const idToken = await getFirebaseIdToken().catch(() => null);
      const res = await fetch("/api/check-allotment", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
        body: JSON.stringify({ ipoId: ipo.id, company: ipo.company, registrar: ipo.registrar, lotSize: ipo.lot || ipo.lotSize || 1, pans, captchaToken: cap.token, captchaAnswer: cap.answer.trim() }),
      });
      const d = await res.json();
      if (d.needsCaptcha) {
        setCap({ image: d.captchaImage || "", token: d.captchaToken || "", answer: "", loading: false });
        setMsg({ tone: "warn", text: d.captchaError || "Enter the captcha shown above." });
      } else if (Array.isArray(d.results)) {
        d.results.forEach((r) => allot.setOutcome(ipo.id, r.id, r.status, r.lotsAllotted || 0, {
          sharesApplied: r.sharesApplied, sharesAllotted: r.sharesAllotted, appNo: r.appNo, applicantName: r.applicantName, message: r.message, liveVerified: r.liveVerified,
        }));
        const s = d.summary || {};
        if (s.allotmentNotOut || (s.notAnnouncedCount || 0) === d.results.length) setMsg({ tone: "", text: `${ipo.registrar || "The registrar"} has not published the allotment yet. Please check back once announced.` });
        else if (d.unsupportedRegistrar) setMsg({ tone: "", text: `Automatic check is not available for ${ipo.registrar || "this registrar"}. Use the registrar's site below.` });
        else setMsg({ tone: "ok", text: `Checked ${d.results.length} PANs: ${s.allottedCount || 0} allotted, ${s.notAllottedCount || 0} not allotted, ${s.notAppliedCount || 0} did not apply${s.notAnnouncedCount ? `, ${s.notAnnouncedCount} pending` : ""}.` });
      } else setMsg({ tone: "warn", text: d.error || "Could not get the status from the registrar." });
    } catch {
      setMsg({ tone: "warn", text: "Network error. Please try again." });
    }
    setChecking(false);
  };

  const actual = listingProfitLossPerLot(ipo);
  const perLot = ipo.status === "Listed" && Number.isFinite(actual) ? actual : ipo.marketDemand?.lotProfit ?? null;
  const outcomes = pans.map((p) => ({ p, o: allot.getOutcome(ipo.id, p.id) }));
  const lots = outcomes.filter(({ o }) => o.status === "Allotted").reduce((n, { o }) => n + (Number(o.lots) || 0), 0);

  if (!pans.length) {
    return (
      <>
        <Empty icon={Users} title="No PANs saved" desc="Add family PANs to your vault to check them together." />
        <Btn icon={UserPlus} onClick={() => { setSheet(null); go("vault"); }}>Add family members</Btn>
      </>
    );
  }
  return (
    <>
      <IPair icon={Gift} k="Allotment" v={dayFull(ipo.allotment)} />
      <IPair icon={Landmark} k="Registrar" v={ipo.registrar || "—"} />
      {isBigshare ? (
        <Card>
          <Between><b>Registrar captcha</b><button className="link" onClick={loadCaptcha}><Ic as={RefreshCw} /> New code</button></Between>
          {cap.image ? <img src={cap.image} alt="Captcha from Bigshare" style={{ height: 44, borderRadius: 10, border: "1px solid var(--edge)" }} /> : <Note>{cap.loading ? "Loading…" : "Captcha unavailable. Tap New code."}</Note>}
          <input value={cap.answer} onChange={(e) => setCap((c) => ({ ...c, answer: e.target.value }))} placeholder="Type the code" autoComplete="off" inputMode="text" aria-label="Captcha code" />
        </Card>
      ) : null}
      <Btn icon={Layers} onClick={run} disabled={checking}>{checking ? "Checking with registrar…" : `Check ${pans.length} PAN${pans.length === 1 ? "" : "s"}`}</Btn>
      {msg ? <Strip tone={msg.tone}>{msg.text}</Strip> : null}
      <Group>
        {outcomes.map(({ p, o }) => (
          <div className="list" key={p.id}>
            <span className={`tile sm ${(OUTCOME[o.status] || OUTCOME["Not Checked"])[0]}`}><Ic as={User} /></span>
            <span className="grow"><b>{p.label}{p.name ? ` · ${p.name}` : ""}</b><small>{maskPan(p.pan)}{o.updatedAt ? ` · ${new Date(o.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}</small></span>
            <Pill tone={(OUTCOME[o.status] || ["grey"])[0]} icon={(OUTCOME[o.status] || [null, Clock])[1]}>
              {o.status === "Not Checked" ? "Not checked" : o.status === "Allotted" ? `Allotted${o.lots ? ` · ${o.lots} lot${o.lots > 1 ? "s" : ""}` : ""}` : o.status}
            </Pill>
          </div>
        ))}
      </Group>
      {lots > 0 ? <Strip tone="ok">{lots} lot{lots > 1 ? "s" : ""} allotted{perLot != null ? ` · ${ipo.status === "Listed" ? "listing gain" : "est. profit (Market Demand · unofficial)"} ${ru(lots * perLot)}` : ""}</Strip> : null}
      {getRegistrarUrl(ipo.registrar) ? <ExtLink href={getRegistrarUrl(ipo.registrar)} icon={ExternalLink}>Open registrar's site</ExtLink> : null}
    </>
  );
}

export function VaultScreen() {
  const { auth, toast } = useApp();
  const fam = useFamilyPans();
  const [form, setForm] = useState(null); // {id?, label, custom, name, pan, boid}
  const [err, setErr] = useState("");
  const [confirmId, setConfirmId] = useState(null);

  const startAdd = () => { setForm({ label: fam.pans.length ? "Spouse" : "Self", custom: "", name: "", pan: "", boid: "" }); setErr(""); };
  const startEdit = (p) => { setForm({ id: p.id, label: LABELS.includes(p.label) ? p.label : "Custom", custom: LABELS.includes(p.label) ? "" : p.label, name: p.name || "", pan: p.pan || "", boid: p.boid || "" }); setErr(""); };
  const save = () => {
    const pan = form.pan.trim().toUpperCase();
    if (!PAN_RE.test(pan)) { setErr("Please enter a valid 10-character Indian PAN (e.g. ABCDE1234F)"); return; }
    const label = form.label === "Custom" ? (form.custom.trim() || "Family") : form.label;
    if (fam.pans.some((p) => p.pan === pan && p.id !== form.id)) { setErr("This PAN is already in your vault."); return; }
    if (form.id) fam.updatePan(form.id, { label, name: form.name, pan, boid: form.boid.trim() });
    else fam.addPan({ label, name: form.name, pan, boid: form.boid });
    toast(form.id ? "Profile updated" : "Profile added");
    setForm(null);
  };

  return (
    <>
      {auth.isLoggedIn
        ? <Strip tone="ok" icon={Shield}>Synced with {auth.user?.email}. The same vault is available on calmcapital.space.</Strip>
        : <Strip icon={Shield}>Saved on this device only. <button className="link" style={{ minHeight: 0 }} onClick={() => auth.signInWithGoogle().catch(() => toast("Sign-in failed"))}>Sign in</button> to use your account's vault on every device.</Strip>}
      <Section icon={Shield} tone="mint" title="Family Vault" action={fam.pans.length ? () => fam.setMasked(!fam.masked) : null} actionLabel={fam.masked ? "Show PANs" : "Hide PANs"} />
      {fam.pans.length ? (
        <Group>
          {fam.pans.map((p) => (
            <div className="list" key={p.id}>
              <span className={`tile ${["", "mint", "sand", "violet", "rose"][fam.pans.indexOf(p) % 5]}`}><Ic as={User} /></span>
              <span className="grow"><b>{p.label}{p.name ? ` · ${p.name}` : ""}</b><small>{fam.masked ? maskPan(p.pan) : p.pan}{p.boid ? ` · BOID ${fam.masked ? "••••" + p.boid.slice(-4) : p.boid}` : ""}</small></span>
              <button className="round" onClick={() => startEdit(p)} aria-label={`Edit ${p.label}`}><Ic as={Pencil} /></button>
              <button className="round" onClick={() => setConfirmId(p.id)} aria-label={`Remove ${p.label}`}><Ic as={Trash2} /></button>
            </div>
          ))}
        </Group>
      ) : <Empty icon={Users} title="Family Vault is empty" desc="Add your PAN and family members' PANs to check allotments together." />}
      {confirmId ? (
        <Card>
          <b>Remove this profile?</b>
          <Note>Its saved allotment results stay in your history.</Note>
          <Btn tone="danger" icon={Trash2} onClick={() => { fam.deletePan(confirmId); setConfirmId(null); toast("Profile removed"); }}>Remove</Btn>
          <Btn tone="light" onClick={() => setConfirmId(null)}>Cancel</Btn>
        </Card>
      ) : null}
      {form ? (
        <Card>
          <h3>{form.id ? "Edit profile" : "Add family member"}</h3>
          <label>Relationship
            <select value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })}>
              {LABELS.map((l) => <option key={l} value={l}>{l === "Self" ? "Self (Primary)" : l}</option>)}
              <option value="Custom">Custom label</option>
            </select>
          </label>
          {form.label === "Custom" ? <label>Custom label<input value={form.custom} maxLength={24} onChange={(e) => setForm({ ...form, custom: e.target.value })} /></label> : null}
          <label>Full name (optional)<input value={form.name} maxLength={60} autoComplete="off" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>PAN<input value={form.pan} maxLength={10} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCDE1234F" onChange={(e) => { setForm({ ...form, pan: e.target.value.toUpperCase() }); setErr(""); }} /></label>
          <label>Demat BOID (optional)<input value={form.boid} maxLength={16} inputMode="numeric" autoComplete="off" onChange={(e) => setForm({ ...form, boid: e.target.value })} /></label>
          {err ? <Strip tone="warn">{err}</Strip> : null}
          <Btn icon={form.id ? Pencil : Plus} onClick={save}>{form.id ? "Save changes" : "Add to vault"}</Btn>
          <Btn tone="light" onClick={() => setForm(null)}>Cancel</Btn>
        </Card>
      ) : <Btn icon={Plus} onClick={startAdd}>Add family member</Btn>}
      <Note>PANs are used only to check allotment on registrar sites. They are never shown in full unless you tap Show PANs.</Note>
      {!auth.isLoggedIn ? <Btn icon={LogIn} tone="light" onClick={() => auth.signInWithGoogle().catch(() => toast("Sign-in failed"))}>Sign in with Google</Btn> : null}
    </>
  );
}

export function RegistrarsScreen() {
  return (
    <>
      <Note>Official allotment status pages. Use these when an automatic check is not available.</Note>
      <Group>{REGISTRARS.map(([name, key], n) => <ListRow key={name} icon={Landmark} tone={["", "mint", "sand", "violet"][n % 4]} title={name} href={getRegistrarUrl(key)} tail={<Ic as={ExternalLink} />} />)}</Group>
      <Group><ListRow icon={Landmark} tone="rose" title="BSE application status" href="https://www.bseindia.com/investors/appli_check.aspx" tail={null} /></Group>
    </>
  );
}
