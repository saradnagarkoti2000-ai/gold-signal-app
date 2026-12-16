// 24/7 gold & silver checker. Runs on GitHub Actions every 30 minutes.
// Gathers market data server-side, runs the app's own signal logic and AI agents
// in headless Chrome, then sends Telegram alerts when a signal turns BUY or SELL.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { runBot } from "./bot.mjs";

const env = process.env;
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DATA = path.join(ROOT, "data");
fs.mkdirSync(DATA, { recursive: true });
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")); } catch { return d; } };
const writeJSON = (f, v) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(v, null, 1));
const log = (...a) => console.log(new Date().toISOString(), ...a);

async function getJSON(url, ms = 20000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (signal-checker)" }, signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}
const med = a => { a = a.filter(x => x > 0).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };

// ---------- candles ----------
const yahooK = async sym => {
  const j = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=2y&interval=1d`);
  const r = j.chart.result[0], q = r.indicators.quote[0];
  return r.timestamp.map((ts, i) => ({ t: ts * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] })).filter(x => x.c != null && x.h != null && x.l != null);
};
const tdK = async sym => {
  if (!env.TWELVEDATA_KEY) throw new Error("no key");
  const j = await getJSON(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=1day&outputsize=400&apikey=${env.TWELVEDATA_KEY}`);
  if (!j.values) throw new Error(j.message || "no data");
  return j.values.slice().reverse().map(v => ({ t: Date.parse(v.datetime + "T00:00:00Z"), o: +v.open, h: +v.high, l: +v.low, c: +v.close }));
};
const binK = async (host, sym) => (await getJSON(`https://${host}/klines?symbol=${sym}&interval=1d&limit=400`)).map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4] }));

const SRC = {
  gold: [["Twelve Data XAU/USD spot", () => tdK("XAU/USD")], ["Yahoo Finance gold futures (GC=F)", () => yahooK("GC=F")],
         ["Binance XAUUSDT", () => binK("fapi.binance.com/fapi/v1", "XAUUSDT")], ["Binance PAXG", () => binK("data-api.binance.vision/api/v3", "PAXGUSDT")]],
  silver: [["Twelve Data XAG/USD spot", () => tdK("XAG/USD")], ["Yahoo Finance silver futures (SI=F)", () => yahooK("SI=F")],
           ["Binance XAGUSDT", () => binK("fapi.binance.com/fapi/v1", "XAGUSDT")]],
};

function tech(k) {
  k = k.filter(x => x.c > 0 && x.h > 0 && x.l > 0); if (k.length < 30) return null;
  const c = k.map(x => x.c), n = c.length, last = c[n - 1];
  const sma = p => n >= p ? c.slice(-p).reduce((a, b) => a + b, 0) / p : null;
  let g = 0, l = 0; for (let i = 1; i <= 14; i++) { const d = c[i] - c[i - 1]; g += Math.max(d, 0); l += Math.max(-d, 0); } g /= 14; l /= 14;
  for (let i = 15; i < n; i++) { const d = c[i] - c[i - 1]; g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14; }
  let atr = 0; for (let i = 1; i < n; i++) { const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - c[i - 1]), Math.abs(k[i].l - c[i - 1])); atr = i <= 14 ? atr + tr / 14 : (atr * 13 + tr) / 14; }
  const y = k.slice(-252), m = k.slice(-20);
  return { price: last, chg1w_pct: n > 5 ? (last / c[n - 6] - 1) * 100 : null, chg1m_pct: n > 21 ? (last / c[n - 22] - 1) * 100 : null,
    sma20: sma(20), sma50: sma(50), sma200: sma(200), rsi14: l === 0 ? 100 : 100 - 100 / (1 + g / l), atr14: atr,
    high52w: Math.max(...y.map(x => x.h)), low52w: Math.min(...y.map(x => x.l)), support: Math.min(...m.map(x => x.l)), resistance: Math.max(...m.map(x => x.h)),
    candles: k.slice(-400).map(x => [x.t || 0, +x.o.toPrecision(6), +x.h.toPrecision(6), +x.l.toPrecision(6), +x.c.toPrecision(6)]) };
}
async function spot(sym) {
  const q = await Promise.all([
    getJSON(`https://api.gold-api.com/price/${sym}`).then(j => +j.price).catch(() => null),
    env.TWELVEDATA_KEY ? getJSON(`https://api.twelvedata.com/price?symbol=${sym}/USD&apikey=${env.TWELVEDATA_KEY}`).then(j => +j.price).catch(() => null) : null,
  ]);
  return { price: med(q), quotes: q.filter(x => x > 0) };
}
function macro(k, isYield) {
  if (!k || k.length < 60) return null;
  const c = k.map(x => x.c), n = c.length, last = c[n - 1], sma50 = c.slice(-50).reduce((a, b) => a + b, 0) / 50, prev = c[n - 22];
  const chg = (last / prev - 1) * 100, trend = Math.abs(chg) < (isYield ? 1 : 0.5) ? "flat" : last > sma50 && chg > 0 ? "up" : last < sma50 && chg < 0 ? "down" : chg > 0 ? "up" : "down";
  return isYield ? { value: last, trend, chg1m_bp: (last - prev) * 100 } : { value: last, trend, chg1m_pct: chg };
}

async function market() {
  const out = { sources: [] }, errs = [];
  for (const m of ["gold", "silver"]) {
    const sp = await spot(m === "gold" ? "XAU" : "XAG");
    for (const [name, f] of SRC[m]) {
      try {
        const t = tech(await f()); if (!t) throw new Error("not enough history");
        if (sp.price && Math.abs(sp.price / t.price - 1) < 0.05) t.price = sp.price;
        out[m] = t;
        out.sources.push({ title: `${m === "gold" ? "Gold" : "Silver"}: daily candles from ${name}${sp.quotes.length ? `, spot cross-checked across ${sp.quotes.length} source(s)` : ""}`, url: "https://github.com/" + (env.GITHUB_REPOSITORY || "") });
        break;
      } catch (e) { errs.push(`${m} ${name}: ${e.message}`); }
    }
    if (!out[m] && sp.price) out[m] = { price: sp.price };
  }
  try { out.dxy = macro(await yahooK("DX-Y.NYB"), false); out.sources.push({ title: "US dollar index from Yahoo Finance (DX-Y.NYB)", url: "https://finance.yahoo.com/quote/DX-Y.NYB" }); } catch (e) { errs.push("DXY: " + e.message); }
  try { out.us10y = macro(await yahooK("^TNX"), true); out.sources.push({ title: "US 10-year yield from Yahoo Finance (^TNX)", url: "https://finance.yahoo.com/quote/%5ETNX" }); } catch (e) { errs.push("10Y: " + e.message); }
  if (errs.length) log("data source notes:", errs.join(" | "));
  return out;
}

// ---------- telegram ----------
async function telegram(text) {
  if (!env.TELEGRAM_TOKEN || !env.TELEGRAM_CHAT) return log("Telegram not set up; alert:", text);
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT, text, disable_web_page_preview: true }) });
  log("Telegram:", r.status);
}

// ---------- main ----------
const now = new Date(), d = now.getUTCDay(), h = now.getUTCHours() + now.getUTCMinutes() / 60;
const state = readJSON("state.json", {}), latest = readJSON("latest.json", {});
if (d === 6 || (d === 0 && h < 22.9) || (d === 5 && h >= 22)) {
  log("Market closed; skipping.");
  let bot = null; try { bot = await runBot({ env, res: null, state, DATA, log, telegram, closed: true }); } catch (e) { log("bot crashed"); }
  writeJSON("latest.json", { ...latest, at: now.toISOString(), skipped: true, bot: bot || latest.bot || null, note: "Market closed. Checks resume when it reopens on Sunday 23:00 UTC." });
  writeJSON("state.json", state);
  process.exit(0);
}

const mk = await market();
try {
  const q = encodeURIComponent("(gold OR silver OR bullion) (price OR prices OR fed OR dollar OR ounce) sourcelang:english");
  const j = await getJSON(`https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=artlist&maxrecords=75&format=json&timespan=2d&sort=datedesc`);
  mk.newsRaw = (j.articles || []).map(a => ({ title: a.title, url: a.url, domain: a.domain }));
  log("News scan:", mk.newsRaw.length, "headlines");
} catch (e) { log("News scan failed:", e.message); }
if (!mk.gold && !mk.silver) { log("No market data at all"); writeJSON("latest.json", { ...latest, at: now.toISOString(), note: "No market data this run." }); process.exit(0); }

// news & macro search at most every 3 hours (saves free AI quota)
const searchDue = !state.lastSearch || now - new Date(state.lastSearch) > 3 * 3600e3;
const agentsDue = !state.lastAgents || now - new Date(state.lastAgents) > 55 * 60e3;
const cached = latest.data ? { news: latest.data.news, events: latest.data.events, fed: latest.data.fed, etfFlows: latest.data.etfFlows, centralBanks: latest.data.centralBanks, sources: [] } : null;

// serve the app locally and run its own logic in headless Chrome
const html = fs.readFileSync(path.join(ROOT, "index.html"));
const srv = http.createServer((q, s) => { s.writeHead(200, { "content-type": "text/html" }); s.end(html); }).listen(0);
await new Promise(r => srv.once("listening", r));
let pw; try { pw = await import("playwright-core"); } catch { pw = await import("playwright"); }
const browser = await pw.chromium.launch(env.CHROME_PATH ? { executablePath: env.CHROME_PATH } : {});
let res;
try {
  const page = await browser.newPage();
  page.on("pageerror", e => log("page error:", e.message));
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  await page.waitForFunction(() => typeof window.serverRun === "function");
  res = await page.evaluate(o => window.serverRun(o), {
    keys: { gemini: env.GEMINI_KEY || "", groq: env.GROQ_KEY || "", openrouter: env.OPENROUTER_KEY || "" },
    td: env.TWELVEDATA_KEY || "", market: mk, cached, skipSearch: !searchDue && !!cached,
    prevAI: latest.ai || null, prevRules: state.rules || null, forceAgents: agentsDue, aiHist: state.aiHist || [],
  });
} finally { await browser.close(); srv.close(); }

// alerts
const sent = [], history = Array.isArray(state.history) ? state.history : [];
for (const m of ["gold", "silver"]) {
  const s = res.signals[m]; if (!s) continue;
  const prev = state.signals?.[m];
  if (s.signal !== prev && (prev || s.signal !== "HOLD")) history.unshift({ metal: m, from: prev || "none", to: s.signal, price: s.price, score: s.score, why: s.why || "", at: now.toISOString(),
    stop: res.plans[m]?.stop ?? null, target: res.plans[m]?.target ?? null });
  if (s.signal !== prev && (s.signal === "BUY" || s.signal === "SELL")) {
    const p = res.plans[m] || {}, dp = m === "gold" ? 2 : 3, f = x => x == null ? "–" : Number(x).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
    const votes = (res.ai?.team || []).map(t => t[m]?.verdict).filter(Boolean);
    const tally = votes.length ? ` · Committee: ${["BUY", "HOLD", "SELL"].map(v => `${votes.filter(x => x === v).length} ${v}`).join(", ")}` : "";
    sent.push(`${m.toUpperCase()} turned ${s.signal} at ${f(s.price)} (was ${prev || "none"})\nScore ${s.score >= 0 ? "+" : ""}${s.score}${tally}\n` +
      (s.signal === "BUY" ? `${p.etype || "Entry"}: ${f(p.entry)} · Stop ${f(p.stop)} · Target ${f(p.target)}` : `At 1:1 leverage: close your ${m} position.`) +
      (s.why ? `\n${s.why}` : ""));
  }
}
// morning brief: once each weekday after 06:00 UTC
const today = now.toISOString().slice(0, 10);
if (state.lastBrief !== today && now.getUTCHours() >= 6 && d >= 1 && d <= 5) {
  const lines = ["Good morning. Gold & silver brief for " + now.toUTCString().slice(0, 16)];
  for (const m of ["gold", "silver"]) {
    const s = res.signals[m], x = res.data[m] || {}, p = res.plans[m] || {}; if (!s) continue;
    const dp = m === "gold" ? 2 : 3, f = v => v == null ? "–" : Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
    const pc = v => v == null ? "–" : (v >= 0 ? "+" : "") + v.toFixed(1) + "%";
    lines.push(`\n${m.toUpperCase()} ${f(x.price)}: ${s.signal} (score ${s.score >= 0 ? "+" : ""}${s.score})\n1 week ${pc(x.chg1w_pct)} · 1 month ${pc(x.chg1m_pct)} · RSI ${x.rsi14 == null ? "–" : Math.round(x.rsi14)}\n` +
      `Support ${f(x.support)} · Resistance ${f(x.resistance)}` + (s.signal === "BUY" ? `\nEntry ${f(p.entry)} · Stop ${f(p.stop)} · Target ${f(p.target)}` : ""));
  }
  const ev = (res.data.events || []).filter(e => { const t = new Date(e.date) - now; return t > -3600e3 && t < 48 * 3600e3; }).slice(0, 4);
  if (ev.length) lines.push("\nNext 48h: " + ev.map(e => `${e.name} (${new Date(e.date).toUTCString().slice(17, 22)} UTC ${new Date(e.date).toUTCString().slice(0, 3)})`).join(" · "));
  const tm = res.ai?.team || [];
  if (tm.length) lines.push("\nCommittee votes: " + ["gold", "silver"].map(m => { const v = tm.map(t => t[m]?.verdict).filter(Boolean); return `${m} ${["BUY", "HOLD", "SELL"].map(k => `${v.filter(x => x === k).length} ${k}`).join("/")}`; }).join(" · "));
  await telegram(lines.join("\n") + "\n\nNot financial advice.");
  state.lastBrief = today;
}

if (sent.length) await telegram("Gold & silver signals\n\n" + sent.join("\n\n") + "\n\nNot financial advice. Always use the stop-loss.");

let bot = null;
try { bot = await runBot({ env, res, state, DATA, log, telegram, closed: false }); } catch (e) { log("bot crashed"); }

const at = now.toISOString();
writeJSON("latest.json", { at, data: res.data, ai: res.ai, signals: res.signals, plans: res.plans, history: history.slice(0, 60), aiHist: (res.aiHist || []).slice(0, 400), bot,
  note: [res.searched ? "News and macro refreshed." : searchDue ? `News search unavailable (${res.srchErr}).` : "News reused from the last 3 hours.",
         res.ranAgents ? "AI agents voted." : "AI agents' last vote reused.", res.agentNote].filter(Boolean).join(" ") });
writeJSON("state.json", { signals: Object.fromEntries(Object.entries(res.signals).map(([m, v]) => [m, v.signal])), rules: res.rules,
  lastSearch: res.searched ? at : state.lastSearch || null, lastAgents: res.ranAgents ? at : state.lastAgents || null, lastRun: at, lastBrief: state.lastBrief || null, history: history.slice(0, 60), aiHist: (res.aiHist || []).slice(0, 400), bot: state.bot || {} });
log("Signals:", JSON.stringify(res.signals), "| alerts sent:", sent.length);
