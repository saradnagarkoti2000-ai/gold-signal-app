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

## Good to know
- Your keys are stored only in that browser, on that device. Never share the file after you've added keys to it. The keys are saved in the browser, not in the file, so the file itself is safe to share.
- Free tiers have daily limits. Each check is 1 search by Gemini plus 1 call per agent. Checking every 1 hour stays well within the free limits.
- The page must stay open for checks, the alarm and Telegram alerts to work. A computer left on with the tab open is the most reliable setup.
- Not financial advice. Always set the stop-loss.
