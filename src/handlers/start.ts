import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { mainMenuKeyboard, inlineButton, inlineKeyboard } from "../toolkit/index.js";
import { getUser, setUser, getWatchlist, addToWatchlist } from "../storage.js";

// ─── Register main-menu items (other handlers import this) ───────────
import { registerMainMenuItem } from "../toolkit/index.js";

registerMainMenuItem({ label: "💰 Prices", data: "price:watchlist", order: 10 });
registerMainMenuItem({ label: "📋 Watchlist", data: "watchlist:manage", order: 20 });
registerMainMenuItem({ label: "🔔 Alerts", data: "alert:create", order: 30 });
registerMainMenuItem({ label: "🌙 Quiet Hours", data: "quiet:configure", order: 40 });

// ─── Onboarding flow ─────────────────────────────────────────────────
const SEED_COINS = [
  { ticker: "BTC", display_name: "Bitcoin", fiat_currency: "usd" },
  { ticker: "ETH", display_name: "Ethereum", fiat_currency: "usd" },
  { ticker: "TON", display_name: "Toncoin", fiat_currency: "usd" },
];

const WELCOME =
  "👋 Welcome to Crypto Watcher!\n\n" +
  "I track crypto prices and alert you when things move.\n\n" +
  "Your watchlist starts with BTC, ETH, and TON. " +
  "Tap a button below to manage it, check prices, or set alerts.";

const composer = new Composer<Ctx>();

composer.command("start", async (ctx) => {
  const userId = ctx.from?.id;
  if (!userId) return;

  // Seed watchlist on first start
  const existing = await getWatchlist(userId);
  if (existing.length === 0) {
    for (const coin of SEED_COINS) {
      await addToWatchlist({
        user_id: userId,
        ticker: coin.ticker,
        display_name: coin.display_name,
        fiat_currency: coin.fiat_currency,
      });
    }
  }

  // Store user record
  await setUser(userId, { telegram_id: userId });

  // Clear any active flow
  ctx.session.step = undefined;
  ctx.session.flow = undefined;

  await ctx.reply(WELCOME, { reply_markup: mainMenuKeyboard() });
});

// "Back to menu" — re-render the main menu in place from any sub-view.
composer.callbackQuery("menu:main", async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(WELCOME, { reply_markup: mainMenuKeyboard() });
});

export default composer;
