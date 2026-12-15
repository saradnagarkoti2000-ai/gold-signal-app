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

## Investment committee, learning model and risk desk

- **Investment committee (AI team tab)**: five departments vote, like a bank's trading floor: Chief Economist, Geopolitics & news, Quant & technical, Flows & sentiment, and the Chief Risk Officer. Gemini runs the first two, Groq the next two and OpenRouter the risk officer; if a key is missing, another agent covers that desk. The in-house learning model votes too when it has proved itself.
- **Learning from results**: every vote is saved. After 7 days the app checks who was right, and members with better records get more weight in later votes. The Chief Risk Officer can veto a BUY.
- **In-house learning model**: a statistical model trains on up to 400 days of price history in your browser and in the cloud checker, tests itself on days it hasn't seen, and only counts when it beats a simple baseline.
- **Risk desk (Signal tab)**: chance of hitting the target before the stop from 3,000 simulations, reward to risk, expected profit, 10-day price range, value at risk, volatility percentile, drawdown, half-Kelly size, and gold–silver correlation.
- **Worldwide news scan**: headlines from the GDELT global news database, scored for their effect on metals, added to the news score.
- **AI usage**: the full committee makes 5 AI calls per check instead of 3. If you hit free limits, choose **More → Settings → AI committee → Lean**.

## Good to know
- Your keys are stored only in that browser, on that device. Never share the file after you've added keys to it. The keys are saved in the browser, not in the file, so the file itself is safe to share.
- Free tiers have daily limits. Each check is 1 search by Gemini plus 1 call per agent. Checking every 1 hour stays well within the free limits.
- The page must stay open for checks, the alarm and Telegram alerts to work. A computer left on with the tab open is the most reliable setup.
- Not financial advice. Always set the stop-loss.
