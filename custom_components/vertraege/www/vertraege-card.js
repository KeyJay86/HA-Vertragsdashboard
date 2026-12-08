/* Verträge-Karte für Home Assistant, Art-Deco-Design.
 * Daten kommen über die WebSocket-Befehle der Integration "vertraege".
 * Alle Texte aus den Daten werden vor der Ausgabe mit esc() maskiert.
 */
const VERSION = "1.3.0";
const BASE = new URL(".", import.meta.url).pathname;

const CATS = [
  { id: "uebersicht", name: "Übersicht", icon: "mdi:view-dashboard-outline" },
  { id: "vers", name: "Versicherungen", icon: "mdi:shield-check-outline", sum: "aller Versicherungen" },
  { id: "energie", name: "Energie", icon: "mdi:lightning-bolt-outline", sum: "aller Energieverträge" },
  { id: "tel", name: "Telefon & Internet", icon: "mdi:wifi", sum: "aller Verträge für Telefon & Internet" },
  { id: "hobby", name: "Hobbys & Sport", icon: "mdi:dumbbell", sum: "aller Verträge für Hobbys & Sport" },
  { id: "abo", name: "Streaming & Abos", icon: "mdi:play-box-multiple-outline", sum: "aller Streaming-Dienste & Abos" },
  { id: "sonst", name: "Sonstiges", icon: "mdi:dots-horizontal-circle-outline", sum: "aller sonstigen Verträge" },
];
const CAT_IDS = CATS.slice(1).map((c) => c.id);
const ARTEN = [["12", "1-Jahres-Vertrag"], ["24", "2-Jahres-Vertrag"], ["0", "Ohne Mindestlaufzeit (monatlich kündbar)"], ["jahr", "Kalenderjahr (Kündigung nur zum 31.12.)"], ["sonst", "Sonstige Laufzeit (Ende selbst eintragen)"]];
const MIT = [["ehe", "Ehepartner/in", "Ehepartner/in"], ["partner", "Lebenspartner/in (nicht ehelich)", "Lebenspartner/in"], ["kinder", "Kinder", "Kinder"]];
const INTERVALS = { 1: "monatlich", 3: "vierteljährlich", 6: "halbjährlich", 12: "jährlich" };
const RENEWALS = [[0, "endet automatisch"], [1, "monatlich kündbar"], [3, "verlängert um 3 Monate"], [6, "verlängert um 6 Monate"], [12, "verlängert um 1 Jahr"], [24, "verlängert um 2 Jahre"]];
const NOTICE = [[0, "jederzeit"], [1, "1 Monat"], [2, "2 Monate"], [3, "3 Monate"], [6, "6 Monate"]];
const PALETTE = ["#c8a96e", "#8fc4b8", "#c9a0b8", "#a0b4d8", "#d8b48a", "#b5c98f"];
const SHARED = { id: "gemeinsam", name: "Gemeinsam", col: "#b9b0a0" };

/* ---------- Hilfsfunktionen ---------- */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => Number(n).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const pd = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fd = (d) => d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const today = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };
const days = (a, b) => Math.round((b - a) / 864e5);
const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();
const addM = (d, m) => {
  const total = d.getMonth() + m, y = d.getFullYear() + Math.floor(total / 12), mo = ((total % 12) + 12) % 12;
  return new Date(y, mo, Math.min(d.getDate(), lastDay(y, mo)));
};
const inDays = (d) => (d === 0 ? "heute" : d === 1 ? "morgen" : `in ${d} Tagen`);
const months = (n) => (n === 12 ? "1 Jahr" : n === 24 ? "2 Jahre" : `${n} Monat${n > 1 ? "e" : ""}`);
const catOf = (id) => CATS.find((c) => c.id === id) || CATS[1];
const artOf = (v) => (ARTEN.some(([k]) => k === v.art) ? v.art : v.zum === "jahr" ? "jahr" : "sonst");
const artName = (a) => (ARTEN.find(([k]) => k === a) || ARTEN[4])[1];
const has = (x) => x !== undefined && x !== null && x !== "";
const num = (n, d = 2) => Number(n).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const numIn = (n) => (has(n) ? String(n).replace(".", ",") : "");
function minEndeFor(art, beginn) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(beginn || "")) return "";
  if (art === "12" || art === "24") { const e = addM(pd(beginn), Number(art)); e.setDate(e.getDate() - 1); return iso(e); }
  if (art === "0") return beginn;
  return "";
}
function facts(v) {
  if (v.cat === "vers") { const m = (Array.isArray(v.mit) ? v.mit : []).map((k) => (MIT.find((x) => x[0] === k) || [])[2]).filter(Boolean); return [[m.length ? m.join(", ") : "nur Versicherungsnehmer", "Mitversichert"]]; }
  const f = [];
  if (v.cat === "energie") { if (has(v.kwh)) f.push([`${num(v.kwh)} ct`, "pro kWh"]); if (has(v.grund)) f.push([eur(v.grund), "Grundpreis / Monat"]); }
  if (v.cat === "tel") { if (has(v.down) || has(v.up)) f.push([`${has(v.down) ? num(v.down, 0) : "–"} / ${has(v.up) ? num(v.up, 0) : "–"}`, "Mbit/s down / up"]); if (has(v.daten)) f.push([v.daten, "Datenvolumen"]); }
  return f;
}

/* Fristberechnung: muss zu calc.py passen. */
function evaluate(v, t) {
  if (v.gek && /^\d{4}-\d{2}-\d{2}$/.test(v.gek_zum || "")) {
    const base = evaluate({ ...v, gek: false }, t), ende = pd(v.gek_zum);
    let start = base.periodStart || pd(v.beginn);
    if (start >= ende) start = pd(v.beginn);
    return { ...base, art: "gekuendigt", ende, kb: null, verpasst: false, periodStart: start, periodEnd: ende, aus: ende < t };
  }
  const mon = Number(v.betrag) / Number(v.int);
  const r = { mon, jahr: mon * 12, art: "frist", verpasst: false, aus: false };
  const frist = Number(v.frist), verl = Number(v.verl);
  if (v.zum === "jahr") {
    const kbOf = (y) => { const d = addM(new Date(y + 1, 0, 1), -frist); d.setDate(d.getDate() - 1); return d; };
    const y = t.getFullYear();
    r.periodStart = new Date(y, 0, 1); r.periodEnd = new Date(y, 11, 31);
    r.ende = r.periodEnd; r.kb = kbOf(y);
    if (r.kb < t) { r.verpasst = true; r.ende = new Date(y + 1, 11, 31); r.kb = kbOf(y + 1); }
    return r;
  }
  const minEnde = pd(v.ende);
  r.minEnde = minEnde;
  if (verl === 0) { r.art = "endet"; r.ende = minEnde; r.kb = null; r.periodStart = pd(v.beginn); r.periodEnd = minEnde; return r; }
  if (verl === 1 && minEnde <= t) { r.art = "frei"; r.ende = addM(t, frist); r.kb = t; return r; }
  let k = 0, ende = minEnde;
  while (ende < t) { k += 1; ende = addM(minEnde, k * verl); }
  r.periodStart = k > 0 ? addM(minEnde, (k - 1) * verl) : pd(v.beginn);
  r.periodEnd = ende;
  let kb = addM(ende, -frist);
  while (kb < t) { r.verpasst = true; k += 1; ende = addM(minEnde, k * verl); kb = addM(ende, -frist); }
  r.ende = ende; r.kb = kb;
  return r;
}

function status(v, t) {
  const r = evaluate(v, t);
  if (r.art === "gekuendigt") { r.st = "end"; r.txt = r.aus ? `Gekündigt, ausgelaufen am ${fd(r.ende)}` : `Bereits gekündigt, läuft aus zum ${fd(r.ende)}`; }
  else if (r.art === "frei") { r.st = "ok"; r.txt = v.frist ? `Monatlich kündbar, Frist ${months(Number(v.frist))}` : "Jederzeit kündbar"; }
  else if (r.art === "endet") {
    r.st = "ok";
    r.txt = r.ende < t ? `Beendet am ${fd(r.ende)}` : `Endet automatisch am ${fd(r.ende)}`;
  } else {
    r.dk = days(t, r.kb);
    const zum = v.zum === "jahr" ? " zum 31.12." : "";
    if (r.verpasst) { r.st = "warn"; r.txt = v.zum === "jahr" ? `Frist verpasst, nächste Kündigung bis ${fd(r.kb)}` : `Frist verpasst, verlängert bis ${fd(r.ende)}`; }
    else if (r.dk <= 30) { r.st = "bad"; r.txt = `Nur noch ${r.dk} Tag${r.dk === 1 ? "" : "e"} kündbar${zum}`; }
    else if (r.dk <= 90) { r.st = "warn"; r.txt = `Kündbar bis ${fd(r.kb)}${zum} (${r.dk} Tage)`; }
    else { r.st = "ok"; r.txt = `Kündbar bis ${fd(r.kb)}${zum}`; }
    if (Number(v.verl) === 1 && v.zum !== "jahr" && !r.verpasst && r.st !== "ok") r.txt += ", danach monatlich";
  }
  const s = r.periodStart, e = r.periodEnd;
  r.pct = r.art === "frei" ? 100 : s && e && e > s ? Math.min(100, Math.max(0, (100 * days(s, t)) / days(s, e))) : 100;
  return r;
}

/* Vorschlag für „läuft aus zum“: das Ende, zu dem eine Kündigung heute wirkt. */
const cancelEnd = (v, t) => iso(evaluate({ ...v, gek: false }, t).ende);

/* ---------- Stil ---------- */
const GOLD = "%23c8a96e", INK = "%230a0a0a";
const ARROW_SVG = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 26'><defs><linearGradient id='l' x1='0' x2='1'><stop offset='0' stop-color='${GOLD}' stop-opacity='0'/><stop offset='1' stop-color='${GOLD}'/></linearGradient><linearGradient id='r' x1='1' x2='0'><stop offset='0' stop-color='${GOLD}' stop-opacity='0'/><stop offset='1' stop-color='${GOLD}'/></linearGradient></defs><rect x='0' y='22' width='44' height='1.2' fill='url(%23l)'/><rect x='76' y='22' width='44' height='1.2' fill='url(%23r)'/><rect x='4' y='19' width='36' height='.8' fill='url(%23l)'/><rect x='80' y='19' width='36' height='.8' fill='url(%23r)'/><path d='M46 26V20H50V26Z M70 26V20H74V26Z' fill='${GOLD}'/><path d='M51 26V16A9 9 0 0 1 69 16V26Z' fill='${GOLD}'/><g fill='none' stroke='${INK}' stroke-width='.9'><path d='M54 26V16A6 6 0 0 1 66 16V26'/><path d='M57 26V16A3 3 0 0 1 63 16V26'/></g><path d='M60 0L61.6 8H58.4Z' fill='${GOLD}'/></svg>`
  .replace(/</g, "%3C").replace(/>/g, "%3E");

const STYLE = `
:host{display:block;--bg:#0a0a0a;--card:#121212;--card2:#171716;--ink:#efe8da;--mute:#9b9384;--line:#2b2924;--frame:#34312c;--gold:#c8a96e;--gold2:#e3cf9f;--gold3:#5f4f33;--ok:#93c29b;--warn:#e39462;--bad:#ec7468;
 background:var(--bg);color:var(--ink);font:16px/1.55 Raleway,system-ui,sans-serif;font-variant-numeric:lining-nums;min-height:calc(100vh - var(--header-height,56px));color-scheme:dark}
*{box-sizing:border-box;min-width:0}
button{font:inherit;color:inherit}
header{position:relative;text-align:center;padding:34px 16px 0;border-bottom:1px solid var(--gold3);overflow:hidden}
header::before{content:'';position:absolute;left:50%;top:100%;width:1400px;height:1400px;transform:translate(-50%,-50%);background:repeating-conic-gradient(from 0deg,#c8a96e1c 0deg 1.2deg,transparent 1.2deg 7.5deg);-webkit-mask:radial-gradient(circle,transparent 0 90px,#000 91px 560px,transparent 700px);mask:radial-gradient(circle,transparent 0 90px,#000 91px 560px,transparent 700px);pointer-events:none}
header>*{position:relative}
h1{font:400 clamp(34px,6vw,54px)/1 Federo,Raleway,serif;letter-spacing:.22em;text-transform:uppercase;margin:0 0 6px;padding-left:.22em}
.sub{display:inline-flex;align-items:center;gap:12px;font-size:13px;letter-spacing:.18em;color:var(--gold)}
.sub::before,.sub::after{content:'';width:46px;height:5px;border-block:1px solid var(--gold)}
nav{display:flex;justify-content:center;padding:22px 8px 0;gap:4px;container-type:inline-size}
nav button{flex:none;background:none;border:0;color:var(--mute);font-weight:600;font-size:14px;letter-spacing:.12em;padding:12px 16px 40px;min-height:48px;cursor:pointer;display:flex;gap:8px;align-items:center;position:relative}
nav button:hover,nav button[aria-selected=true]{color:var(--ink)}
nav button[aria-selected=true]::after{content:'';position:absolute;left:50%;bottom:0;width:148px;height:32px;transform:translateX(-50%);background:url("data:image/svg+xml,${ARROW_SVG}") center bottom/contain no-repeat;pointer-events:none}
nav button:focus-visible{outline:1px solid var(--gold);outline-offset:-4px}
nav ha-icon{--mdc-icon-size:19px;color:var(--gold)}
@container (max-width:1080px){nav button{padding:12px 10px 40px;letter-spacing:.06em;font-size:13px}}
@container (max-width:880px){nav button{flex:1 1 0;min-width:0;flex-direction:column;justify-content:flex-start;gap:6px;font-size:11px;letter-spacing:.04em;line-height:1.25;text-align:center;padding:10px 3px 38px}nav ha-icon{--mdc-icon-size:22px} nav button[aria-selected=true]::after{width:108px;height:28px}}
@container (max-width:540px){nav button .lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}nav button{padding:10px 2px 34px}nav button[aria-selected=true]::after{width:84px;height:24px}}
main{max-width:1240px;margin:0 auto;padding:30px max(3vw,14px) 120px}
.who{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:center;margin-bottom:26px}
.who>span{font-size:12px;color:var(--mute);margin-right:6px;letter-spacing:.16em}
.pill{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:4px 16px 4px 4px;border:1px solid var(--line);border-radius:22px;background:transparent;color:var(--mute);font-weight:600;font-size:14px;cursor:pointer}
.pill[aria-pressed=true]{border-color:var(--gold3);color:var(--ink);background:#15130f}
.pill:focus-visible{outline:1px solid var(--gold);outline-offset:2px}
.av{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;color:#0a0a0a;font-weight:700;font-size:12px;overflow:hidden}
.av img{width:100%;height:100%;object-fit:cover}
.av ha-icon{--mdc-icon-size:18px;color:var(--gold)}
h2.h{font-size:14px;font-weight:700;letter-spacing:.18em;color:var(--mute);margin:8px 0 14px;display:flex;flex-wrap:wrap;gap:0 8px;align-items:baseline;justify-content:center;text-align:center}
h2.h>span{letter-spacing:.06em;font-weight:400}
.sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:30px;border-block:1px solid var(--gold3);position:relative}
.sum::before,.sum::after{content:'';position:absolute;inset-inline:0;height:1px;background:var(--line)}
.sum::before{top:4px}.sum::after{bottom:4px}
.tile{padding:22px 18px;text-align:center;position:relative;display:flex;flex-direction:column;align-items:center;gap:2px}
.tile+.tile::before{content:'';position:absolute;left:0;top:22%;bottom:22%;width:1px;background:linear-gradient(transparent,var(--gold3),transparent)}
.tile b{display:block;font:400 clamp(24px,3.2vw,34px)/1.15 Federo,serif;white-space:nowrap;letter-spacing:.03em}
.tile span{font-size:12px;color:var(--mute);letter-spacing:.14em}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(290px,100%),1fr));gap:22px}
.c{position:relative;background:var(--card);padding:24px 22px 20px;cursor:pointer;border:1px solid var(--frame);box-shadow:inset 0 0 0 4px var(--card),inset 0 0 0 5px #ffffff0d;text-align:left;width:100%;transition:border-color .25s,background .25s}
.c:hover,.c:focus-visible{border-color:var(--gold3);outline:none;background:var(--card2)}
.c::before,.c::after,.orn::before,.orn::after,.ic::before,.ic::after{content:'';position:absolute;pointer-events:none;border:0 solid var(--gold)}
.c::before{top:6px;left:6px;width:12px;height:12px;border-top-width:1px;border-left-width:1px}
.c::after{bottom:6px;right:6px;width:12px;height:12px;border-bottom-width:1px;border-right-width:1px}
.orn{position:absolute;inset:-1px;pointer-events:none}
.orn::before{top:0;left:0;width:24px;height:24px;border-top-width:2.5px;border-left-width:2.5px}
.orn::after{bottom:0;right:0;width:24px;height:24px;border-bottom-width:2.5px;border-right-width:2.5px}
.ch{display:flex;gap:14px;align-items:center}
.ic{flex:none;width:44px;height:44px;display:grid;place-items:center;color:var(--gold);border:1px solid var(--frame);box-shadow:inset 0 0 0 3px var(--card),inset 0 0 0 4px #ffffff10;position:relative;--mdc-icon-size:20px}
.ic::before{top:-1px;left:-1px;width:9px;height:9px;border-top-width:2px;border-left-width:2px}
.ic::after{bottom:-1px;right:-1px;width:9px;height:9px;border-bottom-width:2px;border-right-width:2px}
.ch h3{margin:0;font:400 19px/1.25 Federo,serif;letter-spacing:.04em;overflow-wrap:anywhere}
.ch p{margin:2px 0 0;font-size:13px;color:var(--mute);overflow-wrap:anywhere}
.price{margin:18px 0 14px;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.price b{font:400 30px/1 Federo,serif;white-space:nowrap}
.price span{font-size:14px;color:var(--mute);white-space:nowrap}
.meter{height:3px;background:var(--line);overflow:hidden}
.meter i{display:block;height:100%;background:var(--gold)}
.row{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--mute);margin-top:8px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;white-space:nowrap}
.chip::before{content:'';width:8px;height:8px;background:currentColor;transform:rotate(45deg);flex:none}
.chip.ok{color:var(--ok)}.chip.warn{color:var(--warn)}.chip.bad{color:var(--bad)}.chip.end{color:var(--gold2)}
.chip.end::before{background:none;border:1px solid currentColor;width:7px;height:7px}
.c.gek h3,.c.gek .price b{color:var(--mute)}
.c.gek .meter i{background:var(--mute)}
.kd{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 24px}
.kd .chk{flex:1 1 220px}
.kd .kz{flex:0 1 200px}
.kz[hidden]{display:none}
.cf{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}
.pay{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--mute);white-space:nowrap}
.pay .av{width:24px;height:24px;font-size:10px}
.empty{grid-column:1/-1;text-align:center;color:var(--mute);padding:52px 16px;border:1px solid var(--line);overflow-wrap:anywhere;white-space:normal}
.empty ha-icon{color:var(--gold);--mdc-icon-size:40px;display:block;margin:0 auto 8px}
.list{border-block:1px solid var(--gold3)}
.li{display:flex;align-items:center;gap:14px;padding:14px 8px;border:0;border-top:1px solid var(--line);cursor:pointer;background:none;width:100%;text-align:left}
.li:first-child{border-top:0}.li:hover{background:#ffffff06}
.li .grow{flex:1}.li small{display:block;color:var(--mute);font-size:13px}
.li .ic{width:36px;height:36px;--mdc-icon-size:17px}
.foot{margin-top:36px;font-size:13px;color:var(--mute);text-align:center}
.foot::before{content:'';display:block;width:120px;height:9px;margin:0 auto 12px;border-block:1px solid var(--gold3)}
.tools{display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-top:12px}
.err{color:var(--bad);text-align:center;margin:0 0 16px}
.fab{position:fixed;right:max(3vw,18px);bottom:26px;width:64px;height:64px;border-radius:50%;border:1px solid var(--gold);background:#0a0a0a;color:var(--gold2);display:grid;place-items:center;cursor:pointer;z-index:4;box-shadow:0 0 0 5px #0a0a0a,0 0 0 6px var(--gold3),0 10px 30px #000;--mdc-icon-size:30px}
.fab:hover{background:#17150f}
.fab:focus-visible{outline:2px solid var(--ink);outline-offset:8px}
.ov{position:fixed;inset:0;z-index:10;background:#000c;display:grid;place-items:center;padding:12px}
.ov[hidden]{display:none}
.dlg{border:1px solid var(--gold3);width:min(580px,100%);max-height:calc(100vh - 24px);overflow:auto;background:var(--card);box-shadow:0 24px 70px #000}
.dh{display:flex;align-items:center;gap:14px;padding:24px 22px 16px;margin:0 12px;border-bottom:1px solid var(--line);position:relative}
.dh::after{content:'';position:absolute;left:50%;bottom:-5px;width:9px;height:9px;background:var(--card);border:1px solid var(--gold);transform:translateX(-50%) rotate(45deg)}
.dh h2{margin:0;font:400 23px/1.2 Federo,serif;letter-spacing:.06em;flex:1;overflow-wrap:anywhere}
.x{background:none;border:0;color:var(--mute);width:44px;height:44px;cursor:pointer;--mdc-icon-size:24px}
.x:hover{color:var(--ink)}
.db{padding:18px 22px 22px}
dl{display:grid;grid-template-columns:minmax(0,12em) minmax(0,1fr);gap:8px 14px;margin:8px 0 0;font-size:15px}
dt{color:var(--mute)}dd{margin:0;overflow-wrap:anywhere}
.sec{display:flex;align-items:center;gap:12px;font-size:12px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:var(--gold);margin:22px 0 6px}
.sec::after{content:'';flex:1;height:1px;background:var(--line)}
.txt{white-space:pre-line;font-size:15px;margin:0;overflow-wrap:anywhere}
form{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
label{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--mute)}
label.w{grid-column:1/-1}
input,select,textarea{font:16px Raleway,sans-serif;font-variant-numeric:lining-nums;color:var(--ink);background:#0a0a0a;border:0;border-bottom:1px solid var(--gold3);padding:10px 2px;min-height:44px;color-scheme:dark;width:100%}
input:disabled{opacity:.4}
input:focus,select:focus,textarea:focus{outline:0;border-bottom-color:var(--gold);background:#100f0c}
.act{grid-column:1/-1;display:flex;justify-content:flex-end;gap:10px;margin-top:8px;flex-wrap:wrap}
.btn{min-height:44px;padding:0 22px;border:1px solid var(--gold);font-weight:600;font-size:14px;letter-spacing:.14em;cursor:pointer;background:var(--gold);color:#0a0a0a}
.btn.t{background:none;color:var(--ink);border-color:var(--gold3)}
.btn.del{background:none;color:var(--bad);border-color:transparent;margin-right:auto}
.btn.del.armed{border-color:var(--bad)}
.btn.sm{min-height:40px;padding:0 16px;font-size:13px}
.btn:disabled{opacity:.5;cursor:wait}
.btn:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.msg{grid-column:1/-1;color:var(--bad);font-size:14px;margin:0}
.spec{display:flex;flex-wrap:wrap;gap:10px 0;margin:0 0 14px;padding:10px 0;border-block:1px solid var(--line)}
.spec>div{flex:1 1 0;min-width:110px;padding:0 12px;border-left:1px solid var(--line)}
.spec>div:first-child{padding-left:0;border-left:0}
.spec b{display:block;font:400 17px/1.25 Federo,serif;letter-spacing:.02em;overflow-wrap:anywhere}
.spec span{font-size:12px;color:var(--mute);letter-spacing:.06em}
.hint{font-size:12px;color:var(--gold);min-height:1em}
input[readonly]{color:var(--mute);border-bottom-style:dashed}
.xf{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px 12px;border:1px solid var(--line);padding:10px 14px 14px;margin:4px 0}
.xf[hidden]{display:none}
.xf legend{font-size:12px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:var(--gold);padding:0 6px}
.chk{grid-column:1/-1;flex-direction:row;align-items:center;gap:10px;font-size:15px;color:var(--ink);min-height:36px;cursor:pointer}
.chk input{width:20px;height:20px;min-height:0;accent-color:var(--gold);margin:0}
@media(max-width:700px){.sum{grid-template-columns:repeat(2,minmax(0,1fr))}.tile:nth-child(3)::before{display:none}}
@media(max-width:480px){.sub::before,.sub::after{width:18px}.sub{letter-spacing:.1em}form{grid-template-columns:minmax(0,1fr)}dl{grid-template-columns:minmax(0,1fr)}dt{margin-top:6px}h1{letter-spacing:.12em}}
@media(prefers-reduced-motion:reduce){.c{transition:none}}
`;

function ensureFonts() {
  if (document.getElementById("vertraege-fonts")) return;
  const s = document.createElement("style");
  s.id = "vertraege-fonts";
  s.textContent = `
@font-face{font-family:'Federo';font-style:normal;font-weight:400;font-display:swap;src:url(${BASE}fonts/federo-latin.woff2) format('woff2')}
@font-face{font-family:'Raleway';font-style:normal;font-weight:400 700;font-display:swap;src:url(${BASE}fonts/raleway-latin-ext.woff2) format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:'Raleway';font-style:normal;font-weight:400 700;font-display:swap;src:url(${BASE}fonts/raleway-latin.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}`;
  document.head.appendChild(s);
}

/* ---------- Karte ---------- */
class VertraegeCard extends HTMLElement {
  constructor() {
    super();
    this._contracts = [];
    this._loaded = false;
    this._error = "";
    this._tab = "vers";
    this._who = "alle";
    this._open = null; // id des offenen Vertrags im Dialog
    this._personsKey = "";
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    this._config = config || {};
    if (this._config.start_tab && CATS.some((c) => c.id === this._config.start_tab)) this._tab = this._config.start_tab;
  }

  static getStubConfig() { return {}; }
  getCardSize() { return 12; }
  getGridOptions() { return { columns: "full" }; }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    if (!this._unsub && !this._subscribing && this.isConnected) this._subscribe();
    const key = this._persons().map((p) => `${p.id}|${p.name}|${p.pic}`).join(";");
    if (key !== this._personsKey) { this._personsKey = key; this._render(); }
  }

  connectedCallback() {
    if (this._hass && !this._unsub && !this._subscribing) this._subscribe();
    this._timer = setInterval(() => this._render(), 60 * 60 * 1000);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    if (this._unsub) { this._unsub.then((u) => u && u()).catch(() => {}); this._unsub = null; }
  }

  _subscribe() {
    this._subscribing = true;
    this._unsub = this._hass.connection
      .subscribeMessage((msg) => {
        this._contracts = Array.isArray(msg.contracts) ? msg.contracts : [];
        this._loaded = true;
        this._error = "";
        this._render();
        if (this._open && this._mode === "detail") {
          if (this._contracts.some((c) => c.id === this._open)) this._detail(this._open);
          else this._close();
        }
      }, { type: "vertraege/subscribe" })
      .catch((err) => {
        this._error = `Die Verträge konnten nicht geladen werden (${err && err.message ? err.message : "Integration nicht eingerichtet?"}).`;
        this._unsub = null;
        this._render();
        return null;
      })
      .finally(() => { this._subscribing = false; });
  }

  _persons() {
    const states = this._hass ? this._hass.states : {};
    const list = Object.keys(states)
      .filter((id) => id.startsWith("person."))
      .sort()
      .map((id, i) => ({ id, name: states[id].attributes.friendly_name || id.slice(7), pic: states[id].attributes.entity_picture || "", col: PALETTE[i % PALETTE.length] }));
    return [...list, SHARED];
  }

  _person(id) {
    return this._persons().find((p) => p.id === id) || { id, name: `Unbekannt (${id})`, col: "#6f6a60" };
  }

  _av(p) {
    if (p.id === "gemeinsam") return `<span class="av" style="background:${p.col}"><ha-icon icon="mdi:account-multiple"></ha-icon></span>`;
    const pic = p.pic && /^\/[^\s"'<>]*$/.test(p.pic) ? `<img src="${esc(p.pic)}" alt="">` : esc(p.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase());
    return `<span class="av" style="background:${p.col}">${pic}</span>`;
  }

  _build() {
    ensureFonts();
    this._built = true;
    this.shadowRoot.innerHTML = `<style>${STYLE}/* lange Hinweise: umbrechen statt verschieben */
.chip{white-space:normal;align-items:flex-start;line-height:1.35;min-width:0}
.chip::before{margin-top:.38em}
.cf{flex-wrap:nowrap;align-items:center}
.cf .chip{flex:1 1 auto}
.cf .pay{flex:none;margin-left:auto}
.list{container-type:inline-size}
.li .grow{flex:1 1 0;min-width:0}
.li .chip{flex:0 1 auto;max-width:46%}
@container (max-width:560px){.li{flex-wrap:wrap;row-gap:8px}.li .chip{flex:1 1 100%;max-width:none;padding-left:50px}}
.sum.per{display:flex;flex-wrap:wrap;justify-content:center}
.sum.per .tile{flex:1 1 140px;max-width:300px}
@media(max-width:700px){.sum.per .tile::before{display:none}}
</style>
      <header><h1>Verträge</h1><span class="sub">Laufzeiten · Kosten · Fristen</span><nav role="tablist"></nav></header>
      <main></main>
      <button class="fab" title="Vertrag hinzufügen" aria-label="Vertrag hinzufügen"><ha-icon icon="mdi:plus"></ha-icon></button>
      <div class="ov" hidden><div class="dlg" role="dialog" aria-modal="true"><div class="dh"><div class="ic"></div><h2></h2><button class="x" data-close aria-label="Schließen"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="db"></div></div></div>
      <input type="file" accept="application/json,.json" hidden>`;
    const root = this.shadowRoot;
    root.querySelector("nav").addEventListener("click", (e) => {
      const b = e.target.closest("[data-tab]");
      if (b && CATS.some((c) => c.id === b.dataset.tab)) { this._tab = b.dataset.tab; this._render(); }
    });
    root.querySelector("main").addEventListener("click", (e) => this._mainClick(e));
    root.querySelector(".fab").addEventListener("click", () => this._form(null));
    const ov = root.querySelector(".ov");
    ov.addEventListener("click", (e) => this._dlgClick(e));
    ov.addEventListener("submit", (e) => this._submit(e));
    ov.addEventListener("change", (e) => {
      if (e.target.name === "art" || e.target.name === "beginn") this._syncArt();
      if (e.target.name === "gek") { const kz = ov.querySelector("form .kz"); kz.hidden = !e.target.checked; if (e.target.checked && !kz.querySelector("input").value) { const d = this._formDraft(e.target.form); if (d) kz.querySelector("input").value = cancelEnd(d, today()); } }
      if (e.target.matches("[data-gek],[data-gek-zum]")) this._saveCancel();
      if (e.target.name === "cat") ov.querySelectorAll(".xf").forEach((x) => { x.hidden = x.dataset.for !== e.target.value; });
    });
    ov.addEventListener("input", (e) => { if (e.target.name === "beginn") this._syncArt(); });
    root.addEventListener("keydown", (e) => { if (e.key === "Escape" && !ov.hidden) this._close(); });
    root.querySelector("input[type=file]").addEventListener("change", (e) => this._importFile(e));
  }

  _visible() {
    return this._who === "alle" ? this._contracts : this._contracts.filter((v) => v.zahler === this._who);
  }

  _tiles(list, t) {
    const evals = list.map((v) => ({ v, r: status(v, t) }));
    const m = evals.reduce((s, x) => s + (x.r.aus ? 0 : x.r.mon), 0);
    const next = evals.filter((x) => x.r.art === "frist").sort((a, b) => a.r.kb - b.r.kb)[0];
    const bereich = this._tab === "uebersicht" ? "aller Verträge" : catOf(this._tab).sum;
    const wer = this._who === "alle" ? "alle Personen" : `bezahlt von ${this._person(this._who).name}`;
    return `<h2 class="h">Gesamtsummen ${esc(bereich)} <span>· ${esc(wer)}</span></h2><div class="sum">
      <div class="tile"><b>${eur(m)}</b><span>Gesamtkosten pro Monat</span></div>
      <div class="tile"><b>${eur(m * 12)}</b><span>Gesamtkosten pro Jahr</span></div>
      <div class="tile"><b>${list.length}</b><span>Anzahl Verträge</span></div>
      <div class="tile"><b>${next ? fd(next.r.kb) : "–"}</b><span>${next ? "Nächste Kündigungsfrist: " + esc(next.v.name) : "Keine offene Kündigungsfrist"}</span></div></div>`;
  }

  _card(v, t) {
    const r = status(v, t), cat = catOf(v.cat), p = this._person(v.zahler);
    let row;
    if (r.art === "gekuendigt") row = r.aus ? `<span>Ausgelaufen am ${fd(r.ende)}</span><span>zählt nicht mehr zu den Kosten</span>` : `<span>Läuft aus zum ${fd(r.ende)}</span><span>${(d => (d < 2 ? inDays(d) : `noch ${d} Tage`))(days(t, r.ende))}</span>`;
    else if (r.art === "frei") row = `<span>Mindestlaufzeit endete ${fd(r.minEnde)}</span><span>Frühestes Ende ${fd(r.ende)}</span>`;
    else if (r.art === "endet") row = `<span>Läuft bis ${fd(r.ende)}</span><span>keine Verlängerung</span>`;
    else if (Number(v.verl) === 1 && v.zum !== "jahr") row = `<span>Mindestlaufzeit bis ${fd(r.periodEnd)}</span><span>danach monatlich kündbar</span>`;
    else if (v.zum === "jahr") row = `<span>Vertragsjahr bis ${fd(r.periodEnd)}</span><span>nur zum Jahresende kündbar</span>`;
    else row = `<span>Läuft bis ${fd(r.periodEnd)}</span><span>verlängert um ${months(Number(v.verl))}</span>`;
    return `<button class="c${r.art === "gekuendigt" ? " gek" : ""}" data-id="${esc(v.id)}"><span class="orn" aria-hidden="true"></span>
      <div class="ch"><div class="ic"><ha-icon icon="${cat.icon}"></ha-icon></div><div><h3>${esc(v.name)}</h3><p>${esc(v.anb)}</p></div></div>
      <div class="price"><b>${eur(r.mon)}</b><span>/ Monat</span><span>${eur(r.jahr)} / Jahr</span></div>
      ${this._spec(v)}
      <div class="meter"><i style="width:${r.pct.toFixed(0)}%"></i></div>
      <div class="row">${row}</div>
      <div class="cf"><span class="chip ${r.st}">${esc(r.txt)}</span><span class="pay">${this._av(p)}${esc(p.name)}</span></div></button>`;
  }

  _spec(v) {
    const f = facts(v);
    return f.length ? `<div class="spec">${f.map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join("")}</div>` : "";
  }

  _render() {
    if (!this._built) return;
    const root = this.shadowRoot, t = today();
    root.querySelector("nav").innerHTML = CATS.map((c) => `<button role="tab" data-tab="${c.id}" aria-selected="${c.id === this._tab}" title="${esc(c.name)}"><ha-icon icon="${c.icon}"></ha-icon><span class="lbl">${esc(c.name)}</span></button>`).join("");
    const persons = this._persons();
    if (this._who !== "alle" && !persons.some((p) => p.id === this._who)) this._who = "alle";
    const who = `<div class="who" role="group" aria-label="Bezahlt von"><span>Bezahlt von</span><button class="pill" data-who="alle" aria-pressed="${this._who === "alle"}"><span class="av" style="background:#2a2824"><ha-icon icon="mdi:account-group"></ha-icon></span>Alle</button>${persons.map((p) => `<button class="pill" data-who="${esc(p.id)}" aria-pressed="${this._who === p.id}">${this._av(p)}${esc(p.name)}</button>`).join("")}</div>`;
    const err = this._error ? `<p class="err">${esc(this._error)}</p>` : "";
    if (!this._loaded) { root.querySelector("main").innerHTML = err || `<p class="foot">Verträge werden geladen …</p>`; return; }
    const tools = `<div class="tools"><button class="btn t sm" data-export>Daten exportieren</button>${this._hass && this._hass.user && this._hass.user.is_admin ? `<button class="btn t sm" data-import>Daten importieren</button>` : ""}</div>`;
    let body;
    if (this._tab === "uebersicht") {
      const vis = this._visible();
      const per = persons.map((p) => ({ p, m: this._contracts.filter((v) => v.zahler === p.id).reduce((s, v) => { const r = status(v, t); return s + (r.aus ? 0 : r.mon); }, 0) }));
      const all = vis.map((v) => ({ v, r: status(v, t) })).sort((a, b) => a.r.aus - b.r.aus || (a.r.kb || a.r.ende) - (b.r.kb || b.r.ende));
      body = this._tiles(vis, t) +
        `<h2 class="h">Gesamtkosten pro Person <span>· alle Verträge</span></h2><div class="sum per">${per.map(({ p, m }) => `<div class="tile">${this._av(p)}<b>${eur(m)}</b><span>${esc(p.name)} pro Monat</span></div>`).join("")}</div>` +
        `<h2 class="h">Alle Kündigungsfristen</h2>` +
        (all.length ? `<div class="list">${all.map(({ v, r }) => `<button class="li" data-id="${esc(v.id)}"><div class="ic"><ha-icon icon="${catOf(v.cat).icon}"></ha-icon></div><div class="grow">${esc(v.name)}<small>${esc(v.anb)} · ${eur(r.mon)} / Monat · ${esc(this._person(v.zahler).name)}</small></div><span class="chip ${r.st}">${esc(r.txt)}</span></button>`).join("")}</div>` : `<div class="empty">Noch keine Verträge erfasst.</div>`);
    } else {
      const list = this._visible().filter((v) => v.cat === this._tab);
      body = this._tiles(list, t) + `<div class="grid">${list.length ? list.map((v) => this._card(v, t)).join("") : `<div class="empty"><ha-icon icon="mdi:file-document-plus-outline"></ha-icon>Noch keine Verträge in ${esc(catOf(this._tab).name)}.<br>Mit dem Plus unten rechts legst du den ersten an.</div>`}</div>`;
    }
    root.querySelector("main").innerHTML = err + who + body + `<p class="foot">Klick auf einen Vertrag öffnet die Details.</p>` + tools;
  }

  _mainClick(e) {
    const w = e.target.closest("[data-who]");
    if (w) { this._who = w.dataset.who; this._render(); return; }
    if (e.target.closest("[data-export]")) { this._export(); return; }
    if (e.target.closest("[data-import]")) { this.shadowRoot.querySelector("input[type=file]").click(); return; }
    const b = e.target.closest("[data-id]");
    if (b) this._detail(b.dataset.id);
  }

  _dialog(title, icon, body) {
    const root = this.shadowRoot, ov = root.querySelector(".ov");
    root.querySelector(".dh h2").textContent = title;
    root.querySelector(".dh .ic").innerHTML = `<ha-icon icon="${icon}"></ha-icon>`;
    root.querySelector(".db").innerHTML = body;
    if (ov.hidden) { this._lastFocus = root.activeElement; ov.hidden = false; }
    const f = root.querySelector(".db form input") || root.querySelector(".dh .x");
    if (f) f.focus();
  }

  _close() {
    this.shadowRoot.querySelector(".ov").hidden = true;
    this._open = null; this._mode = null;
    if (this._lastFocus && this._lastFocus.focus) this._lastFocus.focus();
  }

  _detail(id) {
    const v = this._contracts.find((x) => x.id === id);
    if (!v) return;
    const t = today(), r = status(v, t), p = this._person(v.zahler), verl = Number(v.verl);
    this._open = id; this._mode = "detail";
    const gek = r.art === "gekuendigt";
    const laufzeit = gek ? [
      `<dt>Vertragsart</dt><dd>${esc(artName(artOf(v)))}</dd>`,
      `<dt>Abgeschlossen am</dt><dd>${fd(pd(v.beginn))}</dd>`,
      `<dt>${r.aus ? "Ausgelaufen am" : "Läuft aus zum"}</dt><dd>${fd(r.ende)}${r.aus ? "" : ` (${inDays(days(t, r.ende))})`}</dd>`,
    ].join("") : [
      `<dt>Vertragsart</dt><dd>${esc(artName(artOf(v)))}</dd>`,
      `<dt>Abgeschlossen am</dt><dd>${fd(pd(v.beginn))}</dd>`,
      verl === 1 && v.zum !== "jahr" ? `<dt>Mindestlaufzeit bis</dt><dd>${fd(r.minEnde)}${r.art === "frei" ? " (abgelaufen)" : ""}</dd>` : "",
      `<dt>${r.art === "frei" ? "Frühestes Ende bei Kündigung heute" : v.zum === "jahr" ? "Nächstmögliches Ende" : r.verpasst ? "Nächstes Laufzeitende" : "Aktuelles Laufzeitende"}</dt><dd>${fd(r.ende)} (in ${days(t, r.ende)} Tagen)</dd>`,
      `<dt>Nach Ablauf</dt><dd>${esc((RENEWALS.find(([k]) => k === verl) || [0, "–"])[1])}</dd>`,
      `<dt>Kündigungsfrist</dt><dd>${Number(v.frist) ? months(Number(v.frist)) : "jederzeit"}</dd>`,
      r.art === "endet" ? "" : `<dt>Kündigen spätestens</dt><dd>${r.art === "frei" ? "jederzeit" : fd(r.kb)}</dd>`,
    ].join("");
    this._dialog(v.name, catOf(v.cat).icon, `<span class="chip ${r.st}">${esc(r.txt)}</span>
      <div class="sec">Kosten</div><dl><dt>Beitrag</dt><dd>${eur(v.betrag)} ${esc(INTERVALS[v.int] || "")}</dd><dt>Pro Monat</dt><dd>${eur(r.mon)}</dd><dt>Pro Jahr</dt><dd>${eur(r.jahr)}</dd></dl>
      <div class="sec">Laufzeit</div><dl>${laufzeit}</dl>
      <div class="sec">Kündigung</div>
      <div class="kd"><label class="chk"><input type="checkbox" data-gek${gek ? " checked" : ""}>Vertrag ist bereits gekündigt</label>
      <label class="kz"${gek ? "" : " hidden"}>Läuft aus zum<input type="date" data-gek-zum value="${esc(gek ? v.gek_zum : cancelEnd(v, t))}"></label></div>
      <div class="sec">Vertrag</div><dl><dt>Bezahlt von</dt><dd><span class="pay" style="color:inherit">${this._av(p)}${esc(p.name)}</span></dd><dt>Anbieter</dt><dd>${esc(v.anb)}</dd><dt>Vertragsnummer</dt><dd>${esc(v.nr) || "–"}</dd><dt>Kundennummer</dt><dd>${esc(v.kdnr) || "–"}</dd><dt>Bereich</dt><dd>${esc(catOf(v.cat).name)}</dd></dl>
      ${v.cat === "vers" ? `<div class="sec">Versicherte Personen</div><dl><dt>Mitversichert</dt><dd>${esc(facts(v)[0][0])}</dd></dl>` : ""}
      ${v.cat === "energie" ? `<div class="sec">Tarif</div><dl><dt>Arbeitspreis</dt><dd>${has(v.kwh) ? num(v.kwh) + " ct/kWh" : "–"}</dd><dt>Grundpreis</dt><dd>${has(v.grund) ? eur(v.grund) + " / Monat" : "–"}</dd></dl>` : ""}
      ${v.cat === "tel" ? `<div class="sec">Leistung</div><dl><dt>Download</dt><dd>${has(v.down) ? num(v.down, 0) + " Mbit/s" : "–"}</dd><dt>Upload</dt><dd>${has(v.up) ? num(v.up, 0) + " Mbit/s" : "–"}</dd><dt>Datenvolumen</dt><dd>${has(v.daten) ? esc(v.daten) : "–"}</dd></dl>` : ""}
      ${v.kond ? `<div class="sec">Konditionen</div><p class="txt">${esc(v.kond)}</p>` : ""}
      ${v.notiz ? `<div class="sec">Notizen</div><p class="txt">${esc(v.notiz)}</p>` : ""}
      <div class="act" style="margin-top:22px"><button class="btn del" data-del>Löschen</button><button class="btn t" data-edit>Bearbeiten</button><button class="btn" data-close>Schließen</button></div>
      <p class="msg" role="alert"></p>`);
  }

  _form(v) {
    const t = today();
    const cat = v ? v.cat : this._tab === "uebersicht" ? "vers" : this._tab;
    const persons = this._persons();
    const payer = v ? v.zahler : this._who !== "alle" ? this._who : persons[0].id;
    const o = (val, lab, sel) => `<option value="${esc(val)}"${String(val) === String(sel) ? " selected" : ""}>${esc(lab)}</option>`;
    const payerOpts = persons.map((p) => o(p.id, p.name, payer)).join("") + (v && !persons.some((p) => p.id === v.zahler) ? o(v.zahler, `Unbekannt (${v.zahler})`, payer) : "");
    const art = v ? artOf(v) : "24";
    const mit = v && Array.isArray(v.mit) ? v.mit : [];
    this._open = v ? v.id : null; this._mode = "form";
    this._dialog(v ? "Vertrag bearbeiten" : "Neuer Vertrag", catOf(cat).icon, `<form novalidate>
      <label class="w">Bezeichnung<input name="name" required maxlength="100" value="${esc(v && v.name)}" placeholder="z. B. Haftpflichtversicherung"></label>
      <label>Anbieter<input name="anb" required maxlength="100" value="${esc(v && v.anb)}"></label>
      <label>Bereich<select name="cat">${CATS.slice(1).map((c) => o(c.id, c.name, cat)).join("")}</select></label>
      <label class="w">Bezahlt von<select name="zahler">${payerOpts}</select></label>
      <label>Beitrag in €<input name="betrag" type="text" inputmode="decimal" autocomplete="off" required maxlength="12" placeholder="0,00" value="${v ? esc(String(v.betrag).replace(".", ",")) : ""}"></label>
      <label>Zahlweise<select name="int">${Object.entries(INTERVALS).map(([k, l]) => o(k, l, v ? v.int : 1)).join("")}</select></label>
      <label>Abgeschlossen am<input name="beginn" type="date" required value="${esc(v ? v.beginn : iso(t))}"></label>
      <label>Vertragsart<select name="art">${ARTEN.map(([k, l]) => o(k, l, art)).join("")}</select></label>
      <label class="w">Ende der Mindestlaufzeit<input name="ende" type="date" value="${esc(v ? v.ende : "")}"><small class="hint"></small></label>
      <label>Nach Ablauf der Laufzeit<select name="verl">${RENEWALS.map(([k, l]) => o(k, l, v ? v.verl : 12)).join("")}</select></label>
      <label>Kündigungsfrist<select name="frist">${NOTICE.map(([k, l]) => o(k, l, v ? v.frist : 3)).join("")}</select></label>
      <fieldset class="xf" data-for="vers"${cat === "vers" ? "" : " hidden"}><legend>Mitversichert</legend>${MIT.map(([k, l]) => `<label class="chk"><input type="checkbox" name="mit" value="${k}"${mit.includes(k) ? " checked" : ""}>${esc(l)}</label>`).join("")}</fieldset>
      <fieldset class="xf" data-for="energie"${cat === "energie" ? "" : " hidden"}><legend>Tarif</legend><label>Arbeitspreis in ct/kWh<input name="kwh" inputmode="decimal" maxlength="10" placeholder="z. B. 29,80" value="${esc(numIn(v && v.kwh))}"></label><label>Grundpreis in € pro Monat<input name="grund" inputmode="decimal" maxlength="10" placeholder="z. B. 12,50" value="${esc(numIn(v && v.grund))}"></label></fieldset>
      <fieldset class="xf" data-for="tel"${cat === "tel" ? "" : " hidden"}><legend>Leistung</legend><label>Download in Mbit/s<input name="down" inputmode="decimal" maxlength="8" placeholder="z. B. 250" value="${esc(numIn(v && v.down))}"></label><label>Upload in Mbit/s<input name="up" inputmode="decimal" maxlength="8" placeholder="z. B. 40" value="${esc(numIn(v && v.up))}"></label><label class="w">Datenvolumen<input name="daten" maxlength="30" placeholder="z. B. 40 GB oder unbegrenzt" value="${esc(v && v.daten)}"></label></fieldset>
      <fieldset class="xf"><legend>Kündigung</legend><label class="chk"><input type="checkbox" name="gek"${v && v.gek ? " checked" : ""}>Vertrag ist bereits gekündigt</label><label class="kz"${v && v.gek ? "" : " hidden"}>Läuft aus zum<input name="gek_zum" type="date" value="${esc(v && v.gek ? v.gek_zum : v ? cancelEnd(v, t) : "")}"></label></fieldset>
      <label>Vertragsnummer<input name="nr" maxlength="100" value="${esc(v && v.nr)}"></label>
      <label>Kundennummer<input name="kdnr" maxlength="100" value="${esc(v && v.kdnr)}"></label>
      <label class="w">Konditionen<textarea name="kond" rows="3" maxlength="2000">${esc(v && v.kond)}</textarea></label>
      <label class="w">Notizen<textarea name="notiz" rows="2" maxlength="2000">${esc(v && v.notiz)}</textarea></label>
      <p class="msg" role="alert"></p>
      <div class="act"><button type="button" class="btn t" data-close>Abbrechen</button><button class="btn" type="submit">Speichern</button></div></form>`);
    this._syncArt();
  }

  _syncArt() {
    const f = this.shadowRoot.querySelector(".db form");
    if (!f) return;
    const art = f.art.value, en = f.ende, h = f.querySelector(".hint"), vl = f.verl;
    en.readOnly = art !== "sonst";
    const forced = art === "jahr" || art === "0";
    if (!forced && vl.disabled) vl.value = "12";
    vl.disabled = forced;
    if (art === "jahr") { en.value = ""; vl.value = "12"; h.textContent = "Läuft immer bis 31.12. und verlängert sich um ein Jahr."; }
    else if (art === "0") { en.value = f.beginn.value; vl.value = "1"; h.textContent = "Keine Mindestlaufzeit, ab Vertragsbeginn monatlich kündbar."; }
    else if (art === "sonst") h.textContent = "Bitte das Ende selbst eintragen.";
    else { en.value = minEndeFor(art, f.beginn.value); h.textContent = f.beginn.value ? "Automatisch aus „Abgeschlossen am“ berechnet." : "Wird berechnet, sobald „Abgeschlossen am“ eingetragen ist."; }
  }

  /* Laufzeitangaben aus dem offenen Formular, um „läuft aus zum“ vorzuschlagen. */
  _formDraft(f) {
    const art = f.art.value, beginn = f.beginn.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(beginn)) return null;
    const ende = art === "sonst" ? f.ende.value : art === "jahr" ? `${today().getFullYear()}-12-31` : minEndeFor(art, beginn);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ende)) return null;
    return { betrag: 0, int: 1, beginn, ende, art, zum: art === "jahr" ? "jahr" : "laufzeit", verl: art === "jahr" ? 12 : art === "0" ? 1 : Number(f.verl.value), frist: Number(f.frist.value) };
  }

  /* Haken „bereits gekündigt“ in der Detailansicht: sofort speichern. */
  async _saveCancel() {
    const root = this.shadowRoot, v = this._contracts.find((x) => x.id === this._open);
    const box = root.querySelector(".db [data-gek]"), date = root.querySelector(".db [data-gek-zum]");
    if (!v || !box || !date) return;
    root.querySelector(".db .kz").hidden = !box.checked;
    if (box.checked && !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return this._msg("Bitte das Datum angeben, zu dem der Vertrag ausläuft.");
    box.disabled = date.disabled = true;
    try {
      await this._hass.callWS({ type: "vertraege/save", contract: { ...v, gek: box.checked, gek_zum: box.checked ? date.value : "" } });
    } catch (err) {
      this._msg(err && err.message ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      box.disabled = date.disabled = false;
    }
  }

  _msg(text) { const m = this.shadowRoot.querySelector(".db .msg"); if (m) m.textContent = text; }

  async _submit(e) {
    e.preventDefault();
    const f = e.target, fdta = new FormData(f), v = {};
    for (const [k, val] of fdta) if (k !== "mit" && k !== "gek") v[k] = typeof val === "string" ? val.trim() : val;
    const gek = f.gek.checked;
    if (gek && !/^\d{4}-\d{2}-\d{2}$/.test(v.gek_zum || "")) return this._msg("Bitte angeben, zu welchem Datum der gekündigte Vertrag ausläuft.");
    const art = ARTEN.some(([k]) => k === v.art) ? v.art : "sonst";
    v.zum = art === "jahr" ? "jahr" : "laufzeit";
    v.verl = art === "jahr" ? 12 : art === "0" ? 1 : Number(f.verl.value);
    if (art !== "jahr" && art !== "sonst") v.ende = minEndeFor(art, v.beginn);
    const dec = (x, max, label) => {
      const t = String(x || "").replace(/\s/g, "").replace(",", ".");
      if (t === "") return null;
      if (!/^\d+(\.\d+)?$/.test(t) || Number(t) > max) throw new Error(`Bitte einen gültigen Wert für ${label} angeben.`);
      return Number(t);
    };
    let extra;
    try {
      extra = {
        mit: v.cat === "vers" ? fdta.getAll("mit").filter((k) => MIT.some(([m]) => m === k)) : [],
        kwh: v.cat === "energie" ? dec(v.kwh, 1000, "den Arbeitspreis") : null,
        grund: v.cat === "energie" ? dec(v.grund, 10000, "den Grundpreis") : null,
        down: v.cat === "tel" ? dec(v.down, 100000, "Download") : null,
        up: v.cat === "tel" ? dec(v.up, 100000, "Upload") : null,
        daten: v.cat === "tel" ? (v.daten || "") : "",
      };
    } catch (err) { return this._msg(err.message); }
    if (!v.name || !v.anb) return this._msg("Bitte Bezeichnung und Anbieter angeben.");
    const raw = String(v.betrag || "").replace(/\s|€/g, "");
    const betrag = /^\d{1,7}([.,]\d{1,2})?$/.test(raw) ? Number(raw.replace(",", ".")) : NaN;
    if (!isFinite(betrag) || betrag > 1000000) return this._msg("Bitte einen gültigen Beitrag angeben, z. B. 12,50.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.beginn || "")) return this._msg("Bitte das Abschlussdatum angeben.");
    if (v.zum === "jahr") v.ende = v.ende || `${today().getFullYear()}-12-31`;
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(v.ende || "")) return this._msg("Bitte das Ende der Laufzeit angeben.");
    if (v.zum !== "jahr" && v.ende < v.beginn) return this._msg("Das Laufzeitende liegt vor dem Abschlussdatum.");
    if (!CAT_IDS.includes(v.cat)) return this._msg("Unbekannter Bereich.");
    const contract = { name: v.name, anb: v.anb, cat: v.cat, zahler: v.zahler, betrag, int: Number(v.int), beginn: v.beginn, ende: v.ende, verl: v.verl, frist: Number(v.frist), zum: v.zum, art, nr: v.nr || "", kdnr: v.kdnr || "", kond: v.kond || "", notiz: v.notiz || "", gek, gek_zum: gek ? v.gek_zum : "", ...extra };
    if (this._open) {
      const old = this._contracts.find((x) => x.id === this._open);
      contract.id = this._open;
      if (v.zum === "jahr" && old && old.ende && !f.ende.value) contract.ende = old.ende;
    }
    const btn = f.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      const res = await this._hass.callWS({ type: "vertraege/save", contract });
      this._tab = contract.cat;
      this._render();
      this._detail(res.contract.id);
    } catch (err) {
      this._msg(err && err.message ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      btn.disabled = false;
    }
  }

  async _dlgClick(e) {
    const ov = this.shadowRoot.querySelector(".ov");
    if (e.target === ov || e.target.closest("[data-close]")) { this._close(); return; }
    if (e.target.closest("[data-edit]")) { this._form(this._contracts.find((x) => x.id === this._open)); return; }
    const del = e.target.closest("[data-del]");
    if (del) {
      if (!del.classList.contains("armed")) { del.classList.add("armed"); del.textContent = "Wirklich löschen?"; return; }
      del.disabled = true;
      try { await this._hass.callWS({ type: "vertraege/delete", contract_id: this._open }); this._close(); }
      catch (err) { this._msg(err && err.message ? err.message : "Löschen fehlgeschlagen."); del.disabled = false; }
      return;
    }
    if (e.target.closest("[data-import-ok]")) {
      const btn = e.target.closest("[data-import-ok]");
      btn.disabled = true;
      try { const res = await this._hass.callWS({ type: "vertraege/import", contracts: this._pendingImport }); this._pendingImport = null; this._close(); this._error = ""; this._render(); this._toast(`${res.count} Verträge importiert.`); }
      catch (err) { this._msg(err && err.message ? err.message : "Import fehlgeschlagen."); btn.disabled = false; }
    }
  }

  _toast(text) {
    const ev = new Event("hass-notification", { bubbles: true, composed: true });
    ev.detail = { message: text };
    this.dispatchEvent(ev);
  }

  _export() {
    const data = JSON.stringify({ format: "vertraege", version: 1, exportiert: new Date().toISOString(), contracts: this._contracts }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = `vertraege-${iso(today())}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async _importFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    let list;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("Datei zu groß");
      const data = JSON.parse(await file.text());
      list = Array.isArray(data) ? data : data && Array.isArray(data.contracts) ? data.contracts : null;
      if (!list) throw new Error("keine Vertragsliste gefunden");
    } catch (err) {
      this._error = `Import nicht möglich: ${err.message}`; this._render(); return;
    }
    this._pendingImport = list; this._open = null; this._mode = "import";
    this._dialog("Daten importieren", "mdi:database-import-outline", `<p class="txt">Die Datei enthält ${list.length} Verträge. Beim Import werden <b>alle bisherigen Verträge ersetzt</b>. Exportiere vorher, wenn du den aktuellen Stand behalten möchtest.</p>
      <p class="msg" role="alert"></p><div class="act" style="margin-top:22px"><button class="btn t" data-close>Abbrechen</button><button class="btn" data-import-ok>Ersetzen und importieren</button></div>`);
  }
}

if (!customElements.get("vertraege-card")) {
  customElements.define("vertraege-card", VertraegeCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "vertraege-card", name: "Verträge (Art Deco)", description: "Vertragsübersicht mit Kosten und Kündigungsfristen", preview: false });
  console.info(`%c VERTRÄGE-KARTE %c ${VERSION} `, "background:#c8a96e;color:#0a0a0a", "background:#0a0a0a;color:#c8a96e");
}
