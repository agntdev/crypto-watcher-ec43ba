import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { inlineButton, inlineKeyboard } from "../toolkit/index.js";
import { getAllUserIds, getAllAlerts, getUser, getWatchlist } from "../storage.js";

const composer = new Composer<Ctx>();

// Owner user ID from env
function getOwnerId(): number | undefined {
  const id = process.env.OWNER_ID;
  if (!id) return undefined;
  const parsed = parseInt(id, 10);
  return isNaN(parsed) ? undefined : parsed;
}

// ─── /dashboard command ───────────────────────────────────────────────
composer.command("dashboard", async (ctx) => {
  await showDashboard(ctx);
});

async function showDashboard(ctx: Ctx) {
  const ownerId = getOwnerId();
  if (ownerId == null) {
    await ctx.reply(
      "⚙️ Dashboard not configured.\n\nSet the OWNER_ID environment variable to enable the owner dashboard.",
    );
    return;
  }

  const userId = ctx.from?.id;
  if (userId !== ownerId) {
    await ctx.reply("🔒 This dashboard is only available to the bot owner.");
    return;
  }

  // Gather metrics
  const allUserIds = await getAllUserIds();
  const allAlerts = await getAllAlerts();
  const activeAlerts = allAlerts.filter((a) => a.active);

  // Count alerts per coin
  const alertCounts = new Map<string, number>();
  for (const a of allAlerts) {
    alertCounts.set(a.ticker, (alertCounts.get(a.ticker) ?? 0) + 1);
  }

  // Top 10 coins by alert count
  const topCoins = [...alertCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const lines: string[] = [];
  lines.push(`📊 Owner Dashboard`);
  lines.push("");
  lines.push(`👥 Active users: ${allUserIds.length}`);
  lines.push(`🔔 Total alerts: ${allAlerts.length} (${activeAlerts.length} active)`);
  lines.push("");

  if (topCoins.length > 0) {
    lines.push("🏆 Top coins by alert count:");
    for (const [ticker, count] of topCoins) {
      lines.push(`  ${ticker}: ${count} alert${count === 1 ? "" : "s"}`);
    }
  } else {
    lines.push("No alerts created yet.");
  }

  await ctx.reply(lines.join("\n"), {
    reply_markup: inlineKeyboard([
      [inlineButton("🔄 Refresh", "dashboard:refresh")],
      [inlineButton("⬅️ Back to menu", "menu:main")],
    ]),
  });
}

// ─── Refresh button ───────────────────────────────────────────────────
composer.callbackQuery("dashboard:refresh", async (ctx) => {
  await ctx.answerCallbackQuery();
  const ownerId = getOwnerId();
  if (ownerId == null || ctx.from?.id !== ownerId) return;

  const allUserIds = await getAllUserIds();
  const allAlerts = await getAllAlerts();
  const activeAlerts = allAlerts.filter((a) => a.active);

  const alertCounts = new Map<string, number>();
  for (const a of allAlerts) {
    alertCounts.set(a.ticker, (alertCounts.get(a.ticker) ?? 0) + 1);
  }
  const topCoins = [...alertCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const lines: string[] = [];
  lines.push(`📊 Owner Dashboard`);
  lines.push("");
  lines.push(`👥 Active users: ${allUserIds.length}`);
  lines.push(`🔔 Total alerts: ${allAlerts.length} (${activeAlerts.length} active)`);
  lines.push("");

  if (topCoins.length > 0) {
    lines.push("🏆 Top coins by alert count:");
    for (const [ticker, count] of topCoins) {
      lines.push(`  ${ticker}: ${count} alert${count === 1 ? "" : "s"}`);
    }
  } else {
    lines.push("No alerts created yet.");
  }

  await ctx.editMessageText(lines.join("\n"), {
    reply_markup: inlineKeyboard([
      [inlineButton("🔄 Refresh", "dashboard:refresh")],
      [inlineButton("⬅️ Back to menu", "menu:main")],
    ]),
  });
});

export default composer;
