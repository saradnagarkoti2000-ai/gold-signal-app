# Gold & silver signals: setup

App: https://saradnagarkoti2000-ai.github.io/gold-signal-app/

## 1. The app (phone or computer)
Open the link above. On iPhone, open it in Safari and tap Share → Add to Home Screen.
Under **More**, add your free AI keys (Gemini, Groq, OpenRouter) and an optional Twelve Data key.

## 2. The 24/7 cloud checker (works with your phone off)
A free GitHub Actions job (`.github/workflows/checker.yml`) runs every 30 minutes, Monday to Friday, whenever the market is open. Each run:
- gets prices from several sources: Twelve Data spot, Yahoo Finance gold and silver futures, Binance, and gold-api.com. The current price is cross-checked across the spot sources.
- gets the US dollar index and the 10-year yield from Yahoo Finance.
- searches the news, Fed outlook and events with Gemini or Groq, at most every 3 hours.
- lets your AI agents vote, at most once an hour or whenever the rules' signal changes.
- sends a **Telegram** message when gold or silver turns BUY or SELL.
- saves its results to the `data` branch. The app shows them automatically.

### Add your keys as GitHub secrets (one time)
In this repository: **Settings → Secrets and variables → Actions → New repository secret**. Add each one you have:

| Name | Value |
|---|---|
| `GEMINI_KEY` | your Gemini API key |
| `GROQ_KEY` | your Groq API key |
| `OPENROUTER_KEY` | your OpenRouter API key |
| `TWELVEDATA_KEY` | your Twelve Data API key (optional, adds true spot prices) |
| `TELEGRAM_TOKEN` | your Telegram bot token |
| `TELEGRAM_CHAT` | your Telegram chat ID |

Secrets are encrypted. They are never shown in the code, the logs or the app.

### Start it
**Actions** tab → **24/7 signal checker** → **Run workflow**. After that it runs on its own. In the app, **More → 24/7 cloud checker** shows when it last ran.

### Good to know
- GitHub may start a scheduled run a few minutes late. That's normal.
- The checker skips runs while the market is closed (Friday 22:00 to Sunday 23:00 UTC).
- Not financial advice. Always use the stop-loss.
