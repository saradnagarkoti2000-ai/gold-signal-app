// Auto-trading bot for Capital.com. Runs inside the 24/7 cloud checker.
// Safety first: 1:1 exposure cap that cannot be raised, demo account unless BOT_LIVE=true,
// stop-loss on every trade, daily loss limit, max trades per day, event and weekend blackouts,
// Telegram /pause and /closeall. Account details are never written to public logs or files:
// they go only to your Telegram chat, and the bot's memory is stored encrypted.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const on = v => String(v || "").trim().toLowerCase() === "true";
const nv = (v, d, lo, hi) => { const n = parseFloat(v); return Math.min(hi, Math.max(lo, isFinite(n) ? n : d)); };
const NAME = { gold: "Gold", silver: "Silver" };

export function botConfig(env) {
  return {
    enabled: on(env.BOT_ENABLED), live: on(env.BOT_LIVE),
    risk: nv(env.BOT_RISK_PCT, 1, 0.1, 5),                  // % of equity lost if the stop is hit
    maxExp: nv(env.BOT_MAX_EXPOSURE, 1, 0.1, 1),            // total metals exposure / equity, never above 1 (1:1)
    maxTrades: Math.round(nv(env.BOT_MAX_TRADES_DAY, 4, 1, 20)),
    maxLoss: nv(env.BOT_MAX_DAILY_LOSS_PCT, 3, 0.5, 20),
    confirm: Math.round(nv(env.BOT_CONFIRM_RUNS, 2, 1, 6)),  // BUY must hold for this many checks in a row
    metals: String(env.BOT_METALS || "gold,silver").toLowerCase().split(",").map(s => s.trim()).filter(m => m === "gold" || m === "silver"),
    epic: { gold: env.BOT_EPIC_GOLD || "GOLD", silver: env.BOT_EPIC_SILVER || "SILVER" },
    creds: !!(env.CAPITAL_API_KEY && env.CAPITAL_IDENTIFIER && env.CAPITAL_PASSWORD),
  };
}

// ---------- encrypted private memory ----------
function vault(env, DATA) {
  const f = path.join(DATA, "bot.enc");
  const key = crypto.createHash("sha256").update("bot-state:" + (env.CAPITAL_API_KEY || "") + ":" + (env.CAPITAL_PASSWORD || "")).digest();
  return {
    load() { try { const b = Buffer.from(fs.readFileSync(f, "utf8"), "base64"); const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString()); } catch { return {}; } },
    save(v) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv); const ct = Buffer.concat([c.update(JSON.stringify(v)), c.final()]); fs.writeFileSync(f, Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")); },
  };
}

// ---------- Telegram commands ----------
async function readCommands(env, pub) {
  if (!env.TELEGRAM_TOKEN || !env.TELEGRAM_CHAT) return [];
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/getUpdates?timeout=0&offset=${(pub.tgOffset || 0) + 1}`);
    const j = await r.json(); const out = [];
    for (const u of j.result || []) {
      pub.tgOffset = Math.max(pub.tgOffset || 0, u.update_id);
      const m = u.message || u.channel_post; if (!m || String(m.chat?.id) !== String(env.TELEGRAM_CHAT)) continue;
      const c = String(m.text || "").trim().toLowerCase().split(/[\s@]/)[0];
      if (["/pause", "/resume", "/status", "/closeall", "/help"].includes(c)) out.push(c);
    }
    return out;
  } catch { return []; }
}

export async function runBot({ env, res, state, DATA, log, telegram, closed }) {
  const cfg = botConfig(env), pub = state.bot = state.bot || {};
  pub.confirm = pub.confirm || {};
  const cmds = await readCommands(env, pub);
  if (cmds.includes("/pause")) pub.paused = true;
  if (cmds.includes("/resume")) pub.paused = false;
  const status = { enabled: cfg.enabled, mode: cfg.live ? "live" : "demo", paused: !!pub.paused, at: new Date().toISOString(), ok: true, note: "", open: 0 };
  const msgs = [];
  const say = t => msgs.push(t);
  const finish = async () => {
    if (cmds.includes("/help")) say("Bot commands: /status · /pause (no new trades) · /resume · /closeall (close every gold and silver position and cancel orders). Commands are read at each check, every 15 minutes.");
    if (cmds.includes("/pause")) say("Paused. No new trades will be opened. Open trades keep their stop-loss and target. Send /resume to restart.");
    if (cmds.includes("/resume") && !status.note.startsWith("Bot is off")) say("Resumed. New trades are allowed again.");
    if (msgs.length) await telegram("🤖 Trading bot (" + status.mode.toUpperCase() + ")\n\n" + msgs.join("\n\n"));
    status.paused = !!pub.paused; return status;
  };

  if (!cfg.enabled) { status.note = "Bot is off (set the BOT_ENABLED variable to true)."; if (cmds.length) say(status.note); return finish(); }
  if (!cfg.creds) { status.note = "Capital.com keys are missing (CAPITAL_API_KEY, CAPITAL_IDENTIFIER, CAPITAL_PASSWORD)."; status.ok = false; if (cmds.length) say(status.note); return finish(); }
  const needSession = !closed || cmds.includes("/status") || cmds.includes("/closeall");
  if (!needSession) { status.note = "Market closed."; return finish(); }

  const V = vault(env, DATA), P = V.load();
  P.open = P.open || {}; P.cooldown = P.cooldown || {}; P.trades = P.trades || [];
  const base = cfg.live ? "https://api-capital.backend-capital.com/api/v1" : "https://demo-api-capital.backend-capital.com/api/v1";
  let tok = {};
  async function api(method, p, body, extra) {
    const r = await fetch(base + p, { method, headers: { "content-type": "application/json", CST: tok.c || "", "X-SECURITY-TOKEN": tok.x || "", ...(extra || {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text(); let j = {}; try { j = t ? JSON.parse(t) : {}; } catch { j = {}; }
    if (!r.ok) throw new Error(`${method} ${p.split("?")[0]} failed: HTTP ${r.status}${j.errorCode ? " " + j.errorCode : ""}`);
    return { j, r };
  }
  const nowD = new Date(), today = nowD.toISOString().slice(0, 10);
  try {
    const s = await api("POST", "/session", { identifier: env.CAPITAL_IDENTIFIER, password: env.CAPITAL_PASSWORD, encryptedPassword: false }, { "X-CAP-API-KEY": env.CAPITAL_API_KEY });
    tok = { c: s.r.headers.get("cst"), x: s.r.headers.get("x-security-token") };
    if (!tok.c || !tok.x) throw new Error("login gave no session tokens");
    if (cfg.live && !P.liveNotice) { say("⚠️ LIVE trading is ON. Real money will be used. Send /pause to stop new trades at any time, or set BOT_LIVE to false to return to the demo account."); P.liveNotice = true; }
    if (!cfg.live) P.liveNotice = false;

    // account and equity in USD
    const accs = (await api("GET", "/accounts")).j.accounts || [];
    const acc = accs.find(a => a.accountId === s.j.currentAccountId) || accs.find(a => a.preferred) || accs[0];
    if (!acc) throw new Error("no trading account found");
    const cur = acc.currency || s.j.currencyIsoCode || "USD", bal = acc.balance || {};
    const eq = (+bal.balance || 0) + (+bal.profitLoss || 0);
    let usdPer = 1;
    if (cur !== "USD") {
      const mid = x => (x.snapshot.bid + x.snapshot.offer) / 2;
      try { usdPer = mid((await api("GET", `/markets/${cur}USD`)).j); }
      catch { usdPer = 1 / mid((await api("GET", `/markets/USD${cur}`)).j); }
    }
    const eqUSD = eq * usdPer;
    if (!(eqUSD > 0)) throw new Error("account equity is zero");
    if (!P.day || P.day.date !== today) P.day = { date: today, equity: eq, trades: 0, lossWarned: false, smallWarned: false };
    const dayLoss = 1 - eq / P.day.equity, lossStop = dayLoss * 100 >= cfg.maxLoss;
    if (lossStop && !P.day.lossWarned) { say(`🛑 Daily loss limit hit (${(dayLoss * 100).toFixed(1)}% today, limit ${cfg.maxLoss}%). No new trades until tomorrow (UTC).`); P.day.lossWarned = true; }

    // keep leverage as low as the account allows (exposure is capped at 1:1 anyway)
    if (!P.levSet) {
      try {
        const pr = (await api("GET", "/accounts/preferences")).j, L = pr.leverages && pr.leverages.COMMODITIES;
        if (L && Array.isArray(L.available) && L.available.length) {
          const lo = Math.min(...L.available);
          if (lo < L.current) { await api("PUT", "/accounts/preferences", { leverages: { COMMODITIES: lo } }); say(`Set commodities leverage to 1:${lo}, the lowest your account allows.`); }
        }
      } catch (e) { log("bot: leverage preference not changed"); }
      P.levSet = true;
    }

    // markets, positions, orders
    const M = {};
    for (const m of cfg.metals) {
      const j = (await api("GET", `/markets/${encodeURIComponent(cfg.epic[m])}`)).j, dr = j.dealingRules || {}, sn = j.snapshot || {};
      M[m] = { epic: cfg.epic[m], bid: +sn.bid, offer: +sn.offer, mid: (+sn.bid + +sn.offer) / 2, status: sn.marketStatus, cur: j.instrument?.currency || "USD",
        unit: +(j.instrument?.lotSize || j.instrument?.contractSize || 1) || 1, min: +(dr.minDealSize?.value || 0.01), step: +(dr.minSizeIncrement?.value || dr.minDealSize?.value || 0.01),
        minStop: dr.minStopOrProfitDistance || null, dec: m === "gold" ? 2 : 3 };
    }
    if (!P.setupSent) {
      say("Connected to Capital.com " + (cfg.live ? "LIVE" : "DEMO") + ".\n" + cfg.metals.map(m => `${NAME[m]} (${M[m].epic}): price ${M[m].mid.toFixed(M[m].dec)} ${M[m].cur}, min size ${M[m].min}, 1 size = ${M[m].unit} oz`).join("\n") +
        `\nRules: risk ${cfg.risk}% per trade, total exposure at most ${cfg.maxExp}× your equity (1:1), max ${cfg.maxTrades} trades a day, daily loss limit ${cfg.maxLoss}%, BUY must hold for ${cfg.confirm} checks in a row.`);
      P.setupSent = true;
    }
    const pos = ((await api("GET", "/positions")).j.positions || []).filter(p => cfg.metals.some(m => M[m].epic === p.market?.epic));
    const ords = ((await api("GET", "/workingorders")).j.workingOrders || []).filter(o => cfg.metals.some(m => M[m].epic === o.workingOrderData?.epic));
    const metalOf = epic => cfg.metals.find(m => M[m].epic === epic);
    const fmt = (m, x) => Number(x).toFixed(M[m].dec);

    // positions that closed since the last check (stop, target or by hand); new fills from limit orders
    const nowIds = new Set(pos.map(p => p.position.dealId));
    for (const id of Object.keys(P.open)) if (!nowIds.has(id)) {
      const o = P.open[id], m = o.metal, px = M[m] ? M[m].bid : null, win = px != null && px > o.entry;
      say(`${NAME[m]} position closed (stop, target or by you). Entry ${fmt(m, o.entry)}, price now about ${px != null ? fmt(m, px) : "–"}: ${win ? "likely a profit" : "likely a loss"}.`);
      if (!win) P.cooldown[m] = Date.now() + 4 * 3600e3;
      delete P.open[id];
    }
    for (const p of pos) if (!P.open[p.position.dealId]) {
      const m = metalOf(p.market.epic); P.open[p.position.dealId] = { metal: m, entry: +p.position.level, at: new Date().toISOString() };
      if (P.seen) say(`${NAME[m]} order filled: ${p.position.direction} ${p.position.size} at ${fmt(m, p.position.level)}, stop ${p.position.stopLevel ?? "–"}, target ${p.position.profitLevel ?? "–"}.`);
    }
    P.seen = true;

    // /closeall
    if (cmds.includes("/closeall")) {
      for (const p of pos) { await api("DELETE", `/positions/${p.position.dealId}`); delete P.open[p.position.dealId]; }
      for (const o of ords) await api("DELETE", `/workingorders/${o.workingOrderData.dealId}`);
      say(`Closed ${pos.length} position(s) and cancelled ${ords.length} order(s). The bot is paused; send /resume to allow new trades.`);
      pub.paused = true; pos.length = 0; ords.length = 0;
    }

    let expUSD = pos.reduce((a, p) => { const m = metalOf(p.market.epic); return a + (+p.position.size) * M[m].unit * M[m].mid * (M[m].cur === "USD" ? 1 : 0); }, 0);
    const ev = (res?.data?.events || []).filter(e => e.impact === "high").map(e => (new Date(e.date) - nowD) / 36e5).filter(h => isFinite(h) && h > -1 && h < 24);
    const fri = nowD.getUTCDay() === 5 && nowD.getUTCHours() >= 17;

    if (!closed && res) for (const m of cfg.metals) {
      const sig = res.signals?.[m]?.signal, plan = res.plans?.[m], md = res.data?.[m] || {}, k = M[m];
      pub.confirm[m] = sig === "BUY" ? (pub.confirm[m] || 0) + 1 : 0;
      const mine = pos.filter(p => p.market.epic === k.epic), myOrd = ords.filter(o => o.workingOrderData.epic === k.epic);
      const scale = md.price ? k.mid / md.price : 1, atr = (md.atr14 || k.mid * 0.012) * scale;

      if (sig === "SELL") { // 1:1 means SELL = get out of longs
        for (const p of mine) if (p.position.direction === "BUY") { await api("DELETE", `/positions/${p.position.dealId}`); delete P.open[p.position.dealId]; say(`${NAME[m]} turned SELL: closed ${p.position.size} at about ${fmt(m, k.bid)} (entry ${fmt(m, p.position.level)}).`); }
        for (const o of myOrd) { await api("DELETE", `/workingorders/${o.workingOrderData.dealId}`); say(`${NAME[m]} turned SELL: cancelled the waiting buy order.`); }
        continue;
      }
      if (sig !== "BUY") for (const o of myOrd) { await api("DELETE", `/workingorders/${o.workingOrderData.dealId}`); say(`${NAME[m]} is no longer BUY: cancelled the waiting buy order at ${fmt(m, o.workingOrderData.orderLevel)}.`); }

      // protect profits: stop to break-even at +1.5 ATR, trail 2 ATR behind from +3 ATR
      for (const p of mine) {
        if (p.position.direction !== "BUY") continue;
        const e = +p.position.level, cur = +(p.position.stopLevel || 0), g = (k.bid - e) / atr;
        let ns = cur; if (g >= 1.5) ns = Math.max(ns, e); if (g >= 3) ns = Math.max(ns, k.bid - 2 * atr);
        ns = +ns.toFixed(k.dec);
        if (ns > cur + atr * 0.1 && ns < k.bid - atr * 0.3) {
          await api("PUT", `/positions/${p.position.dealId}`, { guaranteedStop: false, stopLevel: ns, ...(p.position.profitLevel ? { profitLevel: +p.position.profitLevel } : {}) });
          say(`${NAME[m]}: moved the stop up to ${fmt(m, ns)} (${g >= 3 ? "trailing" : "break-even"}) to lock in profit.`);
        }
      }

      // new entry
      const why = [];
      if (sig !== "BUY") continue;
      if (pub.confirm[m] < cfg.confirm) { status.note += `${NAME[m]} BUY seen ${pub.confirm[m]}/${cfg.confirm} times. `; continue; }
      if (mine.length || myOrd.length) continue;
      if (pub.paused) why.push("paused"); if (lossStop) why.push("daily loss limit");
      if (P.day.trades >= cfg.maxTrades) why.push("max trades today");
      if ((P.cooldown[m] || 0) > Date.now()) why.push("cooling down after a loss");
      if (k.status !== "TRADEABLE") why.push("market not tradeable");
      if (ev.length) why.push("big event within 24 hours"); if (fri) why.push("late Friday");
      if (k.cur !== "USD") why.push("instrument not priced in USD");
      if (!plan || !(plan.stop < plan.entry) || !(plan.target > plan.entry) || !md.price) why.push("no valid plan");
      if (why.length) { status.note += `${NAME[m]} BUY not traded: ${why.join(", ")}. `; continue; }

      const limit = /limit|pullback|dip/i.test(plan.etype || "") && plan.entry < md.price * 0.999;
      const entry = +(limit ? plan.entry * scale : k.offer).toFixed(k.dec);
      const sd = (plan.entry - plan.stop) * scale, td = (plan.target - plan.entry) * scale;
      const stop = +(entry - sd).toFixed(k.dec), target = +(entry + td).toFixed(k.dec);
      if (k.minStop && k.minStop.value) { const md2 = k.minStop.unit === "PERCENTAGE" ? entry * k.minStop.value / 100 : +k.minStop.value; if (sd < md2) { status.note += `${NAME[m]}: stop closer than the broker allows. `; continue; } }
      const sizeRisk = (eqUSD * cfg.risk / 100) / (sd * k.unit);
      const sizeCap = Math.max(0, eqUSD * cfg.maxExp - expUSD) / (entry * k.unit);
      const size = Math.floor(Math.min(sizeRisk, sizeCap) / k.step + 1e-9) * k.step;
      const sz = +size.toFixed(6);
      if (!(sz >= k.min)) { if (!P.day.smallWarned) { say(`${NAME[m]} BUY not traded: the safe size (${Math.min(sizeRisk, sizeCap).toFixed(4)}) is below Capital.com's minimum (${k.min}). Add funds or raise BOT_RISK_PCT.`); P.day.smallWarned = true; } continue; }

      if (limit) {
        const gtd = new Date(Date.now() + 24 * 3600e3).toISOString().slice(0, 19);
        await api("POST", "/workingorders", { epic: k.epic, direction: "BUY", size: sz, level: entry, type: "LIMIT", goodTillDate: gtd, stopLevel: stop, profitLevel: target });
        say(`🟢 ${NAME[m]} BUY confirmed. Placed a LIMIT buy for ${sz} at ${fmt(m, entry)} (waits for the dip, valid 24 h).\nStop ${fmt(m, stop)} · Target ${fmt(m, target)} · Max loss about ${(sz * k.unit * sd / usdPer).toFixed(0)} ${cur}`);
      } else {
        const ref = (await api("POST", "/positions", { epic: k.epic, direction: "BUY", size: sz, guaranteedStop: false, stopLevel: stop, profitLevel: target })).j.dealReference;
        let c = {}; try { c = (await api("GET", `/confirms/${ref}`)).j; } catch {}
        if (c.dealStatus && c.dealStatus !== "ACCEPTED") { say(`${NAME[m]} BUY was rejected by Capital.com (${c.reason || c.dealStatus}).`); continue; }
        const id = (c.affectedDeals && c.affectedDeals[0] && c.affectedDeals[0].dealId) || c.dealId;
        if (id) P.open[id] = { metal: m, entry: +(c.level || entry), at: new Date().toISOString() };
        say(`🟢 ${NAME[m]} BUY confirmed. Bought ${sz} at about ${fmt(m, c.level || entry)}.\nStop ${fmt(m, stop)} · Target ${fmt(m, target)} · Max loss about ${(sz * k.unit * sd / usdPer).toFixed(0)} ${cur}`);
      }
      P.day.trades++; expUSD += sz * k.unit * entry;
      P.trades.unshift({ at: new Date().toISOString(), metal: m, size: sz, entry, stop, target, type: limit ? "limit" : "market" }); P.trades = P.trades.slice(0, 200);
    }

    status.open = Object.keys(P.open).length;
    if (cmds.includes("/status")) {
      say(`Status: ${pub.paused ? "PAUSED" : "active"} · equity ${eq.toFixed(2)} ${cur} (${dayLoss >= 0 ? "-" : "+"}${Math.abs(dayLoss * 100).toFixed(2)}% today) · trades today ${P.day.trades}/${cfg.maxTrades}\n` +
        (pos.length ? pos.map(p => { const m = metalOf(p.market.epic); return `${NAME[m]} ${p.position.direction} ${p.position.size} at ${fmt(m, p.position.level)} · stop ${p.position.stopLevel ?? "–"} · target ${p.position.profitLevel ?? "–"} · P/L ${(+p.position.upl || 0).toFixed(2)}`; }).join("\n") : "No open gold or silver positions.") +
        (ords.length ? "\nWaiting orders: " + ords.map(o => `${NAME[metalOf(o.workingOrderData.epic)]} buy ${o.workingOrderData.orderSize} at ${o.workingOrderData.orderLevel}`).join(", ") : "") +
        "\nSignals: " + cfg.metals.map(m => `${NAME[m]} ${res?.signals?.[m]?.signal || "–"} (BUY ${pub.confirm[m] || 0}/${cfg.confirm})`).join(" · "));
    }
    pub.lastErr = "";
  } catch (e) {
    status.ok = false; status.note = "Bot error: " + e.message;
    if (pub.lastErr !== e.message) say("⚠️ " + status.note + ". It will try again at the next check. Open trades keep their stop-loss and target at Capital.com.");
    pub.lastErr = e.message;
  } finally {
    V.save(P);
    try { if (tok.c) await api("DELETE", "/session"); } catch {}
  }
  log(`bot: ${status.mode}, ${status.ok ? "ok" : "error"}, ${msgs.length} message(s) sent to Telegram`);
  status.note = status.note.trim();
  return finish();
}
