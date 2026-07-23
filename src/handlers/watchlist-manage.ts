import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { registerMainMenuItem, inlineButton, inlineKeyboard } from "../toolkit/index.js";
import { getWatchlist, addToWatchlist, removeFromWatchlist } from "../storage.js";
import { resolveCoinId, getDisplayName } from "../price-api.js";

const composer = new Composer<Ctx>();

// ─── Menu entry ───────────────────────────────────────────────────────
composer.callbackQuery("watchlist:manage", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const watchlist = await getWatchlist(userId);
  if (watchlist.length === 0) {
    await ctx.editMessageText(
      "📋 Your watchlist is empty.\n\nAdd a coin to start tracking prices.",
      { reply_markup: watchMenuKeyboard([]) },
    );
    return;
  }

  const lines = watchlist.map((w) => `• ${w.ticker} — ${w.display_name}`);
  await ctx.editMessageText(
    `📋 Your watchlist:\n\n${lines.join("\n")}\n\nTap a button below to add or remove coins.`,
    { reply_markup: watchMenuKeyboard(watchlist.map((w) => w.ticker)) },
  );
});

function watchMenuKeyboard(tickers: string[]) {
  const rows = [
    [inlineButton("➕ Add coin", "watchlist:add")],
  ];
  if (tickers.length > 0) {
    rows.push([inlineButton("🗑 Remove coin", "watchlist:remove")]);
  }
  rows.push([inlineButton("⬅️ Back to menu", "menu:main")]);
  return inlineKeyboard(rows);
}

// ─── Add coin flow ────────────────────────────────────────────────────
composer.callbackQuery("watchlist:add", async (ctx) => {
  await ctx.answerCallbackQuery();
  ctx.session.step = "awaiting_add_coin";
  await ctx.editMessageText(
    "Type the ticker or name of the coin to add (e.g. SOL, AVAX, Dogecoin).",
    {
      reply_markup: inlineKeyboard([[inlineButton("Cancel", "watchlist:manage")]]),
    },
  );
});

composer.on("message:text", async (ctx, next) => {
  if (ctx.session.step !== "awaiting_add_coin") return next();

  const input = ctx.message.text.trim().toUpperCase();
  const userId = ctx.from?.id;
  if (!userId) return;

  ctx.session.step = undefined;

  // Try to resolve the coin
  const coinId = await resolveCoinId(input);
  if (!coinId) {
    await ctx.reply(
      `Couldn't find a coin matching "${input}". Check the spelling and try again.`,
      {
        reply_markup: inlineKeyboard([
          [inlineButton("⬅️ Back to watchlist", "watchlist:manage")],
        ]),
      },
    );
    return;
  }

  const displayName = getDisplayName(coinId);
  const watchlist = await getWatchlist(userId);
  if (watchlist.some((w) => w.ticker === input)) {
    await ctx.reply(
      `${displayName} (${input}) is already on your watchlist.`,
      {
        reply_markup: inlineKeyboard([
          [inlineButton("⬅️ Back to watchlist", "watchlist:manage")],
        ]),
      },
    );
    return;
  }

  await addToWatchlist({
    user_id: userId,
    ticker: input,
    display_name: displayName,
    fiat_currency: "usd",
  });

  await ctx.reply(
    `✅ Added ${displayName} (${input}) to your watchlist.`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("➕ Add another", "watchlist:add")],
        [inlineButton("⬅️ Back to watchlist", "watchlist:manage")],
      ]),
    },
  );
});

// ─── Remove coin flow ─────────────────────────────────────────────────
composer.callbackQuery("watchlist:remove", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const watchlist = await getWatchlist(userId);
  if (watchlist.length === 0) {
    await ctx.editMessageText("📋 Your watchlist is empty — nothing to remove.", {
      reply_markup: inlineKeyboard([
        [inlineButton("➕ Add coin", "watchlist:add")],
        [inlineButton("⬅️ Back to menu", "menu:main")],
      ]),
    });
    return;
  }

  const buttons = watchlist.map((w) => [
    inlineButton(`🗑 ${w.ticker}`, `watchlist:rm:${w.ticker}`),
  ]);
  buttons.push([inlineButton("⬅️ Back to watchlist", "watchlist:manage")]);

  await ctx.editMessageText("Tap a coin to remove it from your watchlist:", {
    reply_markup: inlineKeyboard(buttons),
  });
});

composer.callbackQuery(/^watchlist:rm:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const ticker = ctx.match![1];
  const userId = ctx.from?.id;
  if (!userId) return;

  await removeFromWatchlist(userId, ticker);

  const watchlist = await getWatchlist(userId);
  if (watchlist.length === 0) {
    await ctx.editMessageText(
      `Removed ${ticker}. Your watchlist is now empty.`,
      {
        reply_markup: inlineKeyboard([
          [inlineButton("➕ Add coin", "watchlist:add")],
          [inlineButton("⬅️ Back to menu", "menu:main")],
        ]),
      },
    );
    return;
  }

  const lines = watchlist.map((w) => `• ${w.ticker} — ${w.display_name}`);
  const buttons = watchlist.map((w) => [
    inlineButton(`🗑 ${w.ticker}`, `watchlist:rm:${w.ticker}`),
  ]);
  buttons.push([inlineButton("⬅️ Back to watchlist", "watchlist:manage")]);

  await ctx.editMessageText(
    `Removed ${ticker}.\n\nYour watchlist:\n${lines.join("\n")}\n\nTap a coin to remove it, or go back.`,
    { reply_markup: inlineKeyboard(buttons) },
  );
});

export default composer;
