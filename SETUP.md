# Gold & silver signals: multi-agent version (no Claude usage)

One file, `index.html`. It runs in any web browser and uses your own free AI keys.

## 1. Get free keys (about 5 minutes)
| Agent | Role in the team | Get a key |
|---|---|---|
| Google Gemini (required) | Searches the web for live data, and acts as the macro & news strategist | https://aistudio.google.com/apikey |
| Groq (optional) | Technical analyst | https://console.groq.com/keys |
| OpenRouter (optional) | Risk manager (free models only) | https://openrouter.ai/keys |

With all three agents, the majority vote decides. With no majority, the team says HOLD.

## 2. Open the app
- **Computer (best for 24/7):** double-click `index.html`, or drag it into Chrome, Edge or Firefox. Leave the tab open.
- **Phone:** the file needs a web address. The easiest way is to drag `index.html` onto https://app.netlify.com/drop on a computer. You get a free link to open on your phone. GitHub Pages works too.

## 3. Set it up
1. Tap **AI agents and your free API keys** and paste your keys. Each agent shows "Connected" and picks a model automatically.
2. Optional, phone alerts: in Telegram, message **@BotFather**, send `/newbot` and copy the token. Send any message to your new bot, then tap **Find my chat ID** and then **Send test message**.
3. Under **Alerts**, choose how often to check and tap **Start 24/7 mode**.

## Pro features

- **Chart** (Signal tab): daily candles with the 20- and 50-day averages, support and resistance, and your entry, stop, target, average cost and price alerts drawn as lines. Tap or drag on it to see each day's prices. Switch between 1, 3 and 6 months.
- **Trades tab**: log each buy and sell you make at your broker. The app works out what you hold, your average cost, open and closed profit, and your win rate. Export it as a CSV file. "My open position" and the AI agents use these holdings automatically.
- **Signal track record** (Trades tab): every past BUY and SELL alert from the app and the cloud checker, whether it hit its target or stop, and how far the price has moved since.
- **Price alerts** (Alerts tab): set "gold above 2,800" or "silver below 30". The app checks every 2 minutes while it is open and sounds the alarm and sends Telegram once the price crosses.
- **Morning brief**: the cloud checker sends a Telegram summary each weekday after 06:00 UTC with prices, signals, key levels, upcoming events and the agents' votes.

## The bank: divisions, departments and control room

The AI team is organised like a top-tier investment bank:

| Division | Departments | AI |
|---|---|---|
| Global Research | Chief Economist · Rates & FX strategy · Commodities research · Geopolitics & news | Gemini |
| Global Markets (Sales & Trading) | Precious metals trading desk · Quantitative research · Flows & positioning · Execution desk | Groq |
| Risk & Control | Chief Risk Officer · Liquidity & counterparty risk · Compliance & suitability · Model validation & audit | OpenRouter |
| Asset & Wealth Management | Portfolio manager · Multi-asset strategist · Treasury · Private banker | Groq |
| Executive committee | Chief Investment Officer (chair) | Gemini |

- Each division answers in one AI call, with a separate view from each department. If a key is missing, another AI covers that division.
- **How the decision is made:** department votes are weighted by each department's track record (checked 7 days after every vote) and the in-house learning model votes when it has proved itself. The Chief Investment Officer then reads all the reports and makes the call. The Chief Risk Officer can veto a BUY, and if the CIO and the vote point opposite ways, the answer is HOLD.
- **Control room (AI team tab), run by the app with no AI:** compliance checks (1:1 rule, risk limit, event blackout, weekend, fresh data, concentration), treasury (cash and exposure), model validation (the learning model is approved or suspended, the committee's record) and operations (data sources, connected AIs, cloud checker).
- **In-house learning model:** trains on up to 400 days of price history, tests itself on days it hasn't seen, and only votes when it beats a simple baseline.
- **Risk desk (Signal tab):** chance of target before stop from 3,000 simulations, reward to risk, expected profit, 10-day range, value at risk, volatility percentile, drawdown, half-Kelly size, gold–silver correlation.
- **Worldwide news scan:** headlines from the GDELT global news database, scored for their effect on metals.
- **AI usage:** Full mode makes 5 AI calls per check (4 divisions + CIO). If you hit free limits, choose **More → Settings → AI committee → Lean** (one division per key, no CIO).

## Auto-trading bot (Capital.com)

The cloud checker can trade for you on Capital.com every 15 minutes while the market is open, with your phone off.

### Before you start
- **Start on the demo account.** The bot uses your Capital.com demo account unless you set `BOT_LIVE` to `true`. Run it on demo for at least 2–4 weeks and check its results first.
- Capital.com gold and silver are **CFDs**. Overnight funding fees apply to positions held past the daily cut-off.
- The bot never uses more than 1:1: total gold + silver exposure is capped at your account equity, so a fall can't trigger a margin close-out. It also sets commodities leverage to the lowest your account allows.
- The bot uses the same signals as the app. No signal is certain and the bot can lose money.

### 1. Create a Capital.com API key
In the Capital.com web platform: **Settings → API integrations → Generate new key**. Turn on two-factor authentication first if asked. Set a **custom password** for the key: that's the password the bot logs in with. Create the key in the same mode (demo or live) you want the bot to use.

### 2. Add 3 secrets on GitHub
Repository → **Settings → Secrets and variables → Actions → New repository secret**:
- `CAPITAL_API_KEY`: the API key
- `CAPITAL_IDENTIFIER`: your Capital.com login email
- `CAPITAL_PASSWORD`: the key's custom password

Telegram (`TELEGRAM_TOKEN`, `TELEGRAM_CHAT`) is strongly recommended: it's how the bot reports every trade and takes your commands.

### 3. Switch it on with variables
Same page → **Variables** tab → **New repository variable**:

| Variable | Value | Default if not set |
|---|---|---|
| `BOT_ENABLED` | `true` to trade, `false` to switch off | off |
| `BOT_LIVE` | `true` for real money | demo |
| `BOT_RISK_PCT` | % of equity lost if a stop is hit (0.1–5) | 1 |
| `BOT_MAX_EXPOSURE` | share of equity in metals (0.1–1, never above 1) | 1 |
| `BOT_MAX_TRADES_DAY` | new trades per day | 4 |
| `BOT_MAX_DAILY_LOSS_PCT` | stop new trades after this loss in a day | 3 |
| `BOT_CONFIRM_RUNS` | checks in a row a BUY must hold | 2 |
| `BOT_METALS` | `gold,silver`, `gold` or `silver` | both |
| `BOT_EPIC_GOLD` / `BOT_EPIC_SILVER` | Capital.com market codes | GOLD / SILVER |

On the first run the bot sends a Telegram message with each market's minimum size and how many ounces 1 unit is. Check these match what you see in the Capital.com app.

### How it trades
- Buys only after the final signal says BUY on 2 checks in a row. If the plan says "buy on a dip", it places a limit order at the dip price, valid 24 hours.
- Every trade gets a stop-loss and a target at Capital.com, so they work even if GitHub is down. The stop moves to break-even at +1.5 ATR and trails 2 ATR behind the price from +3 ATR.
- Closes the metal when the signal turns SELL, and cancels waiting orders when BUY fades. It never goes short.
- No new trades: when paused, after the daily loss limit, after the daily trade limit, for 4 hours after a losing trade, within 24 hours of a high-impact event, or late on Friday.

### Control it from Telegram
`/status` · `/pause` · `/resume` · `/closeall` (closes everything, then pauses) · `/help`. Commands are read at each check, so replies take up to 15 minutes. To switch the bot off completely, set `BOT_ENABLED` to `false`.

### Privacy
Your repository is public, so the bot writes no balances or trade details to GitHub. Details go only to your Telegram chat, and the bot's memory is stored encrypted with your Capital.com secrets.

## Good to know
- Your keys are stored only in that browser, on that device. Never share the file after you've added keys to it. The keys are saved in the browser, not in the file, so the file itself is safe to share.
- Free tiers have daily limits. Each check is 1 search by Gemini plus 1 call per agent. Checking every 1 hour stays well within the free limits.
- The page must stay open for checks, the alarm and Telegram alerts to work. A computer left on with the tab open is the most reliable setup.
- Not financial advice. Always set the stop-loss.
