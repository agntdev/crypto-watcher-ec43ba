import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { registerMainMenuItem, inlineButton, inlineKeyboard, type InlineButton } from "../toolkit/index.js";
import { getWatchlist, createAlert, getAlerts, deleteAlert, updateAlert } from "../storage.js";
import { resolveCoinId, getDisplayName } from "../price-api.js";

const composer = new Composer<Ctx>();

// ─── Helper: generate alert ID ────────────────────────────────────────
function alertId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// ─── Menu entry: show existing alerts ─────────────────────────────────
composer.callbackQuery("alert:create", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const alerts = await getAlerts(userId);
  if (alerts.length === 0) {
    await ctx.editMessageText(
      "🔔 No alerts yet.\n\nCreate one to get notified when prices move.",
      {
        reply_markup: inlineKeyboard([
          [inlineButton("➕ Create alert", "alert:new")],
          [inlineButton("⬅️ Back to menu", "menu:main")],
        ]),
      },
    );
    return;
  }

  const lines = alerts.map((a) => {
    const status = a.active ? "🟢" : "⏸️";
    if (a.alert_type === "threshold") {
      return `${status} ${a.ticker}: price ${a.threshold_value ? `$${a.threshold_value}` : "?"}`;
    }
    return `${status} ${a.ticker}: ${a.percent_value ? `${a.percent_value}%` : "?"} move`;
  });

  await ctx.editMessageText(
    `🔔 Your alerts:\n\n${lines.join("\n")}\n\nTap a button below.`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("➕ Create alert", "alert:new")],
        [inlineButton("🗑 Manage alerts", "alert:manage")],
        [inlineButton("⬅️ Back to menu", "menu:main")],
      ]),
    },
  );
});

// ─── Manage alerts (toggle / delete) ──────────────────────────────────
composer.callbackQuery("alert:manage", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const alerts = await getAlerts(userId);
  if (alerts.length === 0) {
    await ctx.editMessageText("🔔 No alerts to manage.", {
      reply_markup: inlineKeyboard([
        [inlineButton("➕ Create alert", "alert:new")],
        [inlineButton("⬅️ Back to menu", "menu:main")],
      ]),
    });
    return;
  }

  const buttons = alerts.map((a) => {
    const status = a.active ? "⏸️" : "▶️";
    return [inlineButton(`${status} ${a.ticker} alert`, `alert:toggle:${a.id}`)];
  });
  buttons.push(
    [inlineButton("🗑 Delete all", "alert:clear")],
    [inlineButton("⬅️ Back to alerts", "alert:create")],
  );

  await ctx.editMessageText("Tap an alert to toggle it, or delete all:", {
    reply_markup: inlineKeyboard(buttons),
  });
});

composer.callbackQuery(/^alert:toggle:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const alertIdVal = ctx.match![1];
  const userId = ctx.from?.id;
  if (!userId) return;

  const alerts = await getAlerts(userId);
  const alert = alerts.find((a) => a.id === alertIdVal);
  if (!alert) {
    await ctx.editMessageText("Alert not found.", {
      reply_markup: inlineKeyboard([[inlineButton("⬅️ Back to alerts", "alert:create")]]),
    });
    return;
  }

  alert.active = !alert.active;
  await updateAlert(userId, alert);

  const status = alert.active ? "resumed" : "paused";
  await ctx.editMessageText(`Alert for ${alert.ticker} ${status}.`, {
    reply_markup: inlineKeyboard([
      [inlineButton("⬅️ Back to alerts", "alert:create")],
    ]),
  });
});

composer.callbackQuery("alert:clear", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const alerts = await getAlerts(userId);
  for (const a of alerts) {
    await deleteAlert(userId, a.id);
  }

  await ctx.editMessageText("All alerts deleted.", {
    reply_markup: inlineKeyboard([
      [inlineButton("➕ Create alert", "alert:new")],
      [inlineButton("⬅️ Back to menu", "menu:main")],
    ]),
  });
});

// ─── New alert flow: pick coin ────────────────────────────────────────
composer.callbackQuery("alert:new", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const watchlist = await getWatchlist(userId);
  const buttons: InlineButton[][] = [];
  for (const w of watchlist) {
    buttons.push([inlineButton(`${w.ticker} — ${w.display_name}`, `alert:coin:${w.ticker}`)]);
  }
  buttons.push([inlineButton("✏️ Type a different ticker", "alert:coin:custom")]);
  buttons.push([inlineButton("⬅️ Back to alerts", "alert:create")]);

  await ctx.editMessageText("Pick a coin for your alert:", {
    reply_markup: inlineKeyboard(buttons),
  });
});

// Handle custom ticker input
composer.callbackQuery("alert:coin:custom", async (ctx) => {
  await ctx.answerCallbackQuery();
  ctx.session.step = "alert:awaiting_ticker";
  await ctx.editMessageText("Type the ticker of the coin (e.g. SOL, PEPE):", {
    reply_markup: inlineKeyboard([[inlineButton("Cancel", "alert:new")]]),
  });
});

composer.on("message:text", async (ctx, next) => {
  if (ctx.session.step !== "alert:awaiting_ticker") return next();

  const input = ctx.message.text.trim().toUpperCase();
  ctx.session.step = undefined;

  const coinId = await resolveCoinId(input);
  if (!coinId) {
    await ctx.reply(
      `Couldn't find a coin matching "${input}". Check the spelling and try again.`,
      {
        reply_markup: inlineKeyboard([
          [inlineButton("⬅️ Back to alerts", "alert:create")],
        ]),
      },
    );
    return;
  }

  await promptAlertType(ctx, input, getDisplayName(coinId));
});

// Handle watchlist coin selection
composer.callbackQuery(/^alert:coin:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const ticker = ctx.match![1];
  if (ticker === "custom") return; // handled above

  const displayName = getDisplayName(await resolveCoinId(ticker) ?? ticker);
  await promptAlertType(ctx, ticker, displayName);
});

async function promptAlertType(ctx: Ctx, ticker: string, displayName: string) {
  ctx.session.flow = { alertTicker: ticker, alertDisplayName: displayName };
  ctx.session.step = "alert:awaiting_type";

  await ctx.reply(
    `What kind of alert for ${displayName} (${ticker})?`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("📊 Price threshold", `alert:type:threshold`)],
        [inlineButton("📈 Percent move", `alert:type:percent`)],
        [inlineButton("Cancel", "alert:create")],
      ]),
    },
  );
}

// ─── Alert type selection ─────────────────────────────────────────────
composer.callbackQuery(/^alert:type:(threshold|percent)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const alertType = ctx.match![1] as "threshold" | "percent";
  const flow = ctx.session.flow as { alertTicker?: string; alertDisplayName?: string } | undefined;
  const ticker = flow?.alertTicker;
  if (!ticker) {
    await ctx.editMessageText("Something went wrong. Start over.", {
      reply_markup: inlineKeyboard([[inlineButton("⬅️ Back to alerts", "alert:create")]]),
    });
    return;
  }

  if (alertType === "threshold") {
    ctx.session.step = "alert:awaiting_threshold";
    await ctx.editMessageText(
      `When should ${ticker} trigger an alert?\n\nType a price in USD (e.g. 100000 for BTC):`,
      {
        reply_markup: inlineKeyboard([[inlineButton("Cancel", "alert:create")]]),
      },
    );
  } else {
    ctx.session.step = "alert:awaiting_percent";
    await ctx.editMessageText(
      `What percent move should trigger an alert for ${ticker}?\n\nType a number (e.g. 5 for 5%):`,
      {
        reply_markup: inlineKeyboard([[inlineButton("Cancel", "alert:create")]]),
      },
    );
  }
});

// ─── Threshold value input ────────────────────────────────────────────
composer.on("message:text", async (ctx, next) => {
  if (ctx.session.step !== "alert:awaiting_threshold") return next();
  const flow = ctx.session.flow as { alertTicker?: string } | undefined;
  const ticker = flow?.alertTicker;
  if (!ticker) return next();

  const value = parseFloat(ctx.message.text.trim());
  if (isNaN(value) || value <= 0) {
    await ctx.reply("Please enter a valid price (a positive number).");
    return;
  }

  ctx.session.step = "alert:awaiting_direction";
  ctx.session.flow = { ...ctx.session.flow, alertThreshold: value };

  await ctx.reply(
    `Alert when ${ticker} goes above or below $${value.toLocaleString()}?`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("⬆️ Above", "alert:dir:above")],
        [inlineButton("⬇️ Below", "alert:dir:below")],
        [inlineButton("Cancel", "alert:create")],
      ]),
    },
  );
});

// ─── Percent value input ──────────────────────────────────────────────
composer.on("message:text", async (ctx, next) => {
  if (ctx.session.step !== "alert:awaiting_percent") return next();
  const flow = ctx.session.flow as { alertTicker?: string } | undefined;
  const ticker = flow?.alertTicker;
  if (!ticker) return next();

  const value = parseFloat(ctx.message.text.trim());
  if (isNaN(value) || value <= 0) {
    await ctx.reply("Please enter a valid percentage (a positive number).");
    return;
  }

  ctx.session.step = "alert:awaiting_window";
  ctx.session.flow = { ...ctx.session.flow, alertPercent: value };

  await ctx.reply(
    `Within what time window? (e.g. 1h, 4h, 24h)\n\nType a number of hours:`,
    {
      reply_markup: inlineKeyboard([[inlineButton("Cancel", "alert:create")]]),
    },
  );
});

// ─── Direction selection ──────────────────────────────────────────────
composer.callbackQuery(/^alert:dir:(above|below)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const direction = ctx.match![1];
  const flow = ctx.session.flow as { alertTicker?: string; alertThreshold?: number } | undefined;
  const ticker = flow?.alertTicker;
  const threshold = flow?.alertThreshold;
  if (!ticker || threshold == null) {
    await ctx.editMessageText("Something went wrong. Start over.", {
      reply_markup: inlineKeyboard([[inlineButton("⬅️ Back to alerts", "alert:create")]]),
    });
    return;
  }

  ctx.session.step = undefined;
  const userId = ctx.from?.id;
  if (!userId) return;

  const id = alertId();
  const dirLabel = direction === "above" ? `above $${threshold.toLocaleString()}` : `below $${threshold.toLocaleString()}`;

  await createAlert({
    id,
    user_id: userId,
    ticker,
    alert_type: "threshold",
    threshold_value: threshold,
    active: true,
    created_at: Date.now(),
  });

  await ctx.editMessageText(
    `✅ Alert created!\n\nYou'll be notified when ${ticker} goes ${dirLabel}.`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("➕ Create another", "alert:new")],
        [inlineButton("⬅️ Back to alerts", "alert:create")],
      ]),
    },
  );
});

// ─── Window input (for percent alerts) ────────────────────────────────
composer.on("message:text", async (ctx, next) => {
  if (ctx.session.step !== "alert:awaiting_window") return next();
  const flow = ctx.session.flow as { alertTicker?: string; alertPercent?: number } | undefined;
  const ticker = flow?.alertTicker;
  const percent = flow?.alertPercent;
  if (!ticker || percent == null) return next();

  const hours = parseFloat(ctx.message.text.trim());
  if (isNaN(hours) || hours <= 0) {
    await ctx.reply("Please enter a valid number of hours.");
    return;
  }

  ctx.session.step = undefined;
  ctx.session.flow = undefined;
  const userId = ctx.from?.id;
  if (!userId) return;

  const id = alertId();
  await createAlert({
    id,
    user_id: userId,
    ticker,
    alert_type: "percent",
    percent_value: percent,
    time_window: hours,
    active: true,
    created_at: Date.now(),
  });

  const windowLabel = hours === 1 ? "1 hour" : `${hours} hours`;
  await ctx.reply(
    `✅ Alert created!\n\nYou'll be notified when ${ticker} moves ${percent}% within ${windowLabel}.`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("➕ Create another", "alert:new")],
        [inlineButton("⬅️ Back to alerts", "alert:create")],
      ]),
    },
  );
});

export default composer;
