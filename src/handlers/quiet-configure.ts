import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { registerMainMenuItem, inlineButton, inlineKeyboard, type InlineButton } from "../toolkit/index.js";
import { getUser, setUser } from "../storage.js";

const composer = new Composer<Ctx>();

const TIME_OPTIONS = [
  { label: "10 PM", value: "22:00" },
  { label: "11 PM", value: "23:00" },
  { label: "12 AM", value: "00:00" },
  { label: "6 AM", value: "06:00" },
  { label: "7 AM", value: "07:00" },
  { label: "8 AM", value: "08:00" },
  { label: "9 AM", value: "09:00" },
];

function formatTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  const hour = h % 12 || 12;
  return `${hour}:${m.toString().padStart(2, "0")} ${ampm}`;
}

// ─── Menu entry ───────────────────────────────────────────────────────
composer.callbackQuery("quiet:configure", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const user = await getUser(userId);
  const start = user?.quiet_hours_start;
  const end = user?.quiet_hours_end;

  let statusText: string;
  if (start && end) {
    statusText = `🌙 Quiet hours: ${formatTime(start)} – ${formatTime(end)}`;
  } else {
    statusText = "🌙 Quiet hours are off.\n\nSet a window to pause alerts while you sleep.";
  }

  await ctx.editMessageText(statusText, {
    reply_markup: quietMenuKeyboard(start, end),
  });
});

function quietMenuKeyboard(start?: string, end?: string) {
  const rows: InlineButton[][] = [];
  if (start && end) {
    rows.push([inlineButton("⏸️ Turn off", "quiet:off")]);
  }
  rows.push([inlineButton("🌙 Set quiet start", "quiet:start")]);
  rows.push([inlineButton("☀️ Set quiet end", "quiet:end")]);
  rows.push([inlineButton("⬅️ Back to menu", "menu:main")]);
  return inlineKeyboard(rows);
}

// ─── Set start time ───────────────────────────────────────────────────
composer.callbackQuery("quiet:start", async (ctx) => {
  await ctx.answerCallbackQuery();
  ctx.session.step = "quiet:awaiting_start";
  await ctx.editMessageText(
    "When should quiet hours begin?\n\nPick a time or type your own (HH:MM, 24h format):",
    {
      reply_markup: timePickerKeyboard("quiet:start.pick"),
    },
  );
});

// ─── Set end time ─────────────────────────────────────────────────────
composer.callbackQuery("quiet:end", async (ctx) => {
  await ctx.answerCallbackQuery();
  ctx.session.step = "quiet:awaiting_end";
  await ctx.editMessageText(
    "When should quiet hours end?\n\nPick a time or type your own (HH:MM, 24h format):",
    {
      reply_markup: timePickerKeyboard("quiet:end.pick"),
    },
  );
});

function timePickerKeyboard(prefix: string) {
  const rows: InlineButton[][] = [];
  for (let i = 0; i < TIME_OPTIONS.length; i += 2) {
    const row: InlineButton[] = [];
    row.push(
      inlineButton(TIME_OPTIONS[i].label, `${prefix}:${TIME_OPTIONS[i].value}`),
    );
    if (i + 1 < TIME_OPTIONS.length) {
      row.push(
        inlineButton(TIME_OPTIONS[i + 1].label, `${prefix}:${TIME_OPTIONS[i + 1].value}`),
      );
    }
    rows.push(row);
  }
  rows.push([inlineButton("Cancel", "quiet:configure")]);
  return inlineKeyboard(rows);
}

// ─── Time picker callbacks ────────────────────────────────────────────
composer.callbackQuery(/^quiet:(start|end)\.pick:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const which = ctx.match![1] as "start" | "end";
  const time = ctx.match![2];
  const userId = ctx.from?.id;
  if (!userId) return;

  const user = (await getUser(userId)) ?? { telegram_id: userId };
  if (which === "start") {
    user.quiet_hours_start = time;
  } else {
    user.quiet_hours_end = time;
  }
  await setUser(userId, user);
  ctx.session.step = undefined;

  await showQuietStatus(ctx, user);
});

// ─── Typed time input ─────────────────────────────────────────────────
composer.on("message:text", async (ctx, next) => {
  if (ctx.session.step !== "quiet:awaiting_start" && ctx.session.step !== "quiet:awaiting_end") return next();

  const input = ctx.message.text.trim();
  const timeRegex = /^(\d{1,2}):(\d{2})$/;
  const match = input.match(timeRegex);
  if (!match) {
    await ctx.reply("Please enter a valid time in HH:MM format (e.g. 22:00, 7:30).");
    return;
  }

  const hour = parseInt(match[1], 10);
  const min = parseInt(match[2], 10);
  if (hour > 23 || min > 59) {
    await ctx.reply("Invalid time. Hour must be 0–23, minutes 0–59.");
    return;
  }

  const time = `${hour.toString().padStart(2, "0")}:${min.toString().padStart(2, "0")}`;
  const which = ctx.session.step === "quiet:awaiting_start" ? "start" : "end";
  ctx.session.step = undefined;

  const userId = ctx.from?.id;
  if (!userId) return;

  const user = (await getUser(userId)) ?? { telegram_id: userId };
  if (which === "start") {
    user.quiet_hours_start = time;
  } else {
    user.quiet_hours_end = time;
  }
  await setUser(userId, user);

  await ctx.reply(`✅ ${which === "start" ? "Quiet start" : "Quiet end"} set to ${formatTime(time)}.`, {
    reply_markup: inlineKeyboard([[inlineButton("⬅️ Back to quiet hours", "quiet:configure")]]),
  });
});

// ─── Turn off quiet hours ─────────────────────────────────────────────
composer.callbackQuery("quiet:off", async (ctx) => {
  await ctx.answerCallbackQuery();
  const userId = ctx.from?.id;
  if (!userId) return;

  const user = (await getUser(userId)) ?? { telegram_id: userId };
  user.quiet_hours_start = undefined;
  user.quiet_hours_end = undefined;
  await setUser(userId, user);

  await ctx.editMessageText("🌙 Quiet hours turned off.", {
    reply_markup: inlineKeyboard([
      [inlineButton("⬅️ Back to menu", "menu:main")],
    ]),
  });
});

// ─── Helper: show current status ──────────────────────────────────────
async function showQuietStatus(ctx: Ctx, user: { quiet_hours_start?: string; quiet_hours_end?: string }) {
  const start = user.quiet_hours_start;
  const end = user.quiet_hours_end;

  let statusText: string;
  if (start && end) {
    statusText = `🌙 Quiet hours: ${formatTime(start)} – ${formatTime(end)}`;
  } else if (start || end) {
    statusText = `🌙 Quiet hours partially set.\nStart: ${start ? formatTime(start) : "not set"}\nEnd: ${end ? formatTime(end) : "not set"}\n\nSet both to enable.`;
  } else {
    statusText = "🌙 Quiet hours are off.\n\nSet a window to pause alerts while you sleep.";
  }

  await ctx.reply(statusText, {
    reply_markup: quietMenuKeyboard(start, end),
  });
}

export default composer;
