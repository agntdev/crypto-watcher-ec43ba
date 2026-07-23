import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { inlineButton, inlineKeyboard } from "../toolkit/index.js";
import { getWatchlist } from "../storage.js";
import { fetchPrices } from "../price-api.js";

const composer = new Composer<Ctx>();

function formatPrice(price: number): string {
  if (price >= 1) return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(8)}`;
}

function formatChange(change: number): string {
  const sign = change >= 0 ? "+" : "";
  return `${sign}${change.toFixed(1)}%`;
}

function priceLine(ticker: string, name: string, price: number, change: number): string {
  const arrow = change >= 0 ? "🟢" : "🔴";
  return `${arrow} ${ticker} (${name}): ${formatPrice(price)}  ${formatChange(change)}`;
}

// ─── /price command ───────────────────────────────────────────────────
composer.command("price", async (ctx) => {
  const userId = ctx.from?.id;
  if (!userId) return;

  const watchlist = await getWatchlist(userId);
  if (watchlist.length === 0) {
    await ctx.reply(
      "📋 Your watchlist is empty.\n\nAdd a coin first, then check prices.",
      {
        reply_markup: inlineKeyboard([
          [inlineButton("➕ Add coin", "watchlist:add")],
        ]),
      },
    );
    return;
  }

  const tickers = watchlist.map((w) => w.ticker);
  const prices = await fetchPrices(tickers);

  if (prices.length === 0) {
    await ctx.reply("Couldn't fetch prices right now. Try again in a moment.", {
      reply_markup: inlineKeyboard([[inlineButton("⬅️ Back to menu", "menu:main")]]),
    });
    return;
  }

  const lines = prices.map((p) => priceLine(p.ticker, p.display_name, p.price_usd, p.change_24h));
  await ctx.reply(`💰 Current prices:\n\n${lines.join("\n")}`, {
    reply_markup: inlineKeyboard([
      [inlineButton("🔄 Refresh", "price:watchlist")],
      [inlineButton("⬅️ Back to menu", "menu:main")],
    ]),
  });
});

// ─── Menu button: show watchlist prices ───────────────────────────────
composer.callbackQuery("price:watchlist", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const watchlist = await getWatchlist(userId);
  if (watchlist.length === 0) {
    await ctx.editMessageText(
      "📋 Your watchlist is empty.\n\nAdd a coin first, then check prices.",
      {
        reply_markup: inlineKeyboard([
          [inlineButton("➕ Add coin", "watchlist:add")],
          [inlineButton("⬅️ Back to menu", "menu:main")],
        ]),
      },
    );
    return;
  }

  const tickers = watchlist.map((w) => w.ticker);
  const prices = await fetchPrices(tickers);

  if (prices.length === 0) {
    await ctx.editMessageText("Couldn't fetch prices right now. Try again in a moment.", {
      reply_markup: inlineKeyboard([
        [inlineButton("🔄 Retry", "price:watchlist")],
        [inlineButton("⬅️ Back to menu", "menu:main")],
      ]),
    });
    return;
  }

  const lines = prices.map((p) => priceLine(p.ticker, p.display_name, p.price_usd, p.change_24h));
  await ctx.editMessageText(`💰 Current prices:\n\n${lines.join("\n")}`, {
    reply_markup: inlineKeyboard([
      [inlineButton("🔄 Refresh", "price:watchlist")],
      [inlineButton("⬅️ Back to menu", "menu:main")],
    ]),
  });
});

// ─── Refresh single coin ──────────────────────────────────────────────
composer.callbackQuery(/^price:single:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const ticker = ctx.match![1];

  const { fetchSinglePrice } = await import("../price-api.js");
  const price = await fetchSinglePrice(ticker);
  if (!price) {
    await ctx.editMessageText(`Couldn't fetch price for ${ticker}. Try again later.`, {
      reply_markup: inlineKeyboard([[inlineButton("⬅️ Back to menu", "menu:main")]]),
    });
    return;
  }

  await ctx.editMessageText(
    priceLine(price.ticker, price.display_name, price.price_usd, price.change_24h),
    {
      reply_markup: inlineKeyboard([
        [inlineButton("🔄 Refresh", `price:single:${price.ticker}`)],
        [inlineButton("⬅️ Back to menu", "menu:main")],
      ]),
    },
  );
});

export default composer;
