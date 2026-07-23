import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { inlineButton, inlineKeyboard } from "../toolkit/index.js";

const composer = new Composer<Ctx>();

const HELP =
  "📖 Crypto Watcher\n\n" +
  "Track crypto prices and get alerts when they move.\n\n" +
  "• 💰 Prices — see current prices for your watchlist\n" +
  "• 📋 Watchlist — add or remove coins\n" +
  "• 🔔 Alerts — set price or percent-change alerts\n" +
  "• 🌙 Quiet Hours — pause alerts while you sleep\n\n" +
  "Tap /start to open the menu.";

const backToMenu = inlineKeyboard([[inlineButton("⬅️ Back to menu", "menu:main")]]);

composer.command("help", async (ctx) => {
  await ctx.reply(HELP);
});

composer.callbackQuery("menu:help", async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(HELP, { reply_markup: backToMenu });
});

export default composer;
