import { resolveSessionStorage } from "./toolkit/session/redis.js";
import type { StorageAdapter } from "grammy";

// ─── Domain data types ────────────────────────────────────────────────
export interface UserData {
  telegram_id: number;
  timezone?: string;
  summary_time?: string;
  quiet_hours_start?: string;
  quiet_hours_end?: string;
}

export interface WatchlistItem {
  user_id: number;
  ticker: string;
  display_name: string;
  fiat_currency: string;
}

export interface AlertRule {
  id: string;
  user_id: number;
  ticker: string;
  alert_type: "threshold" | "percent";
  threshold_value?: number;
  percent_value?: number;
  time_window?: number;
  active: boolean;
  last_fired?: number;
  created_at: number;
}

export interface NotificationRecord {
  id: string;
  user_id: number;
  rule_id: string;
  coin: string;
  old_price: number;
  new_price: number;
  percent_change: number;
  timestamp: number;
}

// ─── Storage singleton ────────────────────────────────────────────────
type StoreType = StorageAdapter<Record<string, unknown>>;
let store: StoreType | null = null;

function getStore(): StoreType {
  if (!store) {
    store = resolveSessionStorage<Record<string, unknown>>(undefined, process.env, (url) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require("./toolkit/session/redis.js") as typeof import("./toolkit/session/redis.js");
      return mod.defaultRedisStorage(url);
    });
  }
  return store;
}

/** Reset the store singleton (test-only). */
export function _resetStore(): void {
  store = null;
}

// ─── Key builders ─────────────────────────────────────────────────────
const K = {
  user: (id: number) => `u:${id}`,
  wlIndex: (userId: number) => `wli:${userId}`,
  wlItem: (userId: number, ticker: string) => `wl:${userId}:${ticker}`,
  alertIndex: (userId: number) => `ai:${userId}`,
  alert: (userId: number, alertId: string) => `a:${userId}:${alertId}`,
  notifIndex: (userId: number) => `ni:${userId}`,
  notif: (userId: number, notifId: string) => `n:${userId}:${notifId}`,
  allUsers: () => "idx:users",
  ownerDashboard: () => "dash:owner",
};

// ─── Generic helpers ──────────────────────────────────────────────────
async function get<T>(key: string): Promise<T | undefined> {
  return (await getStore().read(key)) as T | undefined;
}
async function put<T>(key: string, value: T): Promise<void> {
  await getStore().write(key, value as Record<string, unknown>);
}
async function del(key: string): Promise<void> {
  await getStore().delete(key);
}

async function getList<T>(indexKey: string, itemFn: (id: string) => string): Promise<T[]> {
  const idx = await get<{ ids: string[] }>(indexKey);
  if (!idx?.ids?.length) return [];
  const items: T[] = [];
  for (const id of idx.ids) {
    const item = await get<T>(itemFn(id));
    if (item) items.push(item);
  }
  return items;
}

async function addToList(indexKey: string, id: string, itemKey: string, value: unknown): Promise<void> {
  await put(itemKey, value);
  const idx = await get<{ ids: string[] }>(indexKey);
  const ids = idx?.ids ?? [];
  if (!ids.includes(id)) {
    ids.push(id);
    await put(indexKey, { ids });
  }
}

async function removeFromList(indexKey: string, id: string, itemKey: string): Promise<void> {
  await del(itemKey);
  const idx = await get<{ ids: string[] }>(indexKey);
  if (idx?.ids) {
    await put(indexKey, { ids: idx.ids.filter((i) => i !== id) });
  }
}

// ─── User ─────────────────────────────────────────────────────────────
export async function getUser(userId: number): Promise<UserData | undefined> {
  return get<UserData>(K.user(userId));
}
export async function setUser(userId: number, data: UserData): Promise<void> {
  await put(K.user(userId), data);
  // Maintain global user index for dashboard
  const idx = await get<{ ids: number[] }>(K.allUsers());
  const ids = idx?.ids ?? [];
  if (!ids.includes(userId)) {
    ids.push(userId);
    await put(K.allUsers(), { ids });
  }
}
export async function getAllUserIds(): Promise<number[]> {
  const idx = await get<{ ids: number[] }>(K.allUsers());
  return idx?.ids ?? [];
}

// ─── Watchlist ────────────────────────────────────────────────────────
export async function getWatchlist(userId: number): Promise<WatchlistItem[]> {
  return getList<WatchlistItem>(K.wlIndex(userId), (t) => K.wlItem(userId, t));
}
export async function addToWatchlist(item: WatchlistItem): Promise<void> {
  await addToList(K.wlIndex(item.user_id), item.ticker, K.wlItem(item.user_id, item.ticker), item);
}
export async function removeFromWatchlist(userId: number, ticker: string): Promise<void> {
  await removeFromList(K.wlIndex(userId), ticker, K.wlItem(userId, ticker));
}

// ─── Alerts ───────────────────────────────────────────────────────────
export async function getAlerts(userId: number): Promise<AlertRule[]> {
  return getList<AlertRule>(K.alertIndex(userId), (id) => K.alert(userId, id));
}
export async function getAlert(userId: number, alertId: string): Promise<AlertRule | undefined> {
  return get<AlertRule>(K.alert(userId, alertId));
}
export async function createAlert(alert: AlertRule): Promise<void> {
  await addToList(K.alertIndex(alert.user_id), alert.id, K.alert(alert.user_id, alert.id), alert);
}
export async function updateAlert(userId: number, alert: AlertRule): Promise<void> {
  await put(K.alert(userId, alert.id), alert);
}
export async function deleteAlert(userId: number, alertId: string): Promise<void> {
  await removeFromList(K.alertIndex(userId), alertId, K.alert(userId, alertId));
}
export async function getAllAlerts(): Promise<AlertRule[]> {
  const userIds = await getAllUserIds();
  const all: AlertRule[] = [];
  for (const uid of userIds) {
    all.push(...(await getAlerts(uid)));
  }
  return all;
}

// ─── Notifications ────────────────────────────────────────────────────
export async function getNotifications(userId: number): Promise<NotificationRecord[]> {
  return getList<NotificationRecord>(K.notifIndex(userId), (id) => K.notif(userId, id));
}
export async function addNotification(notif: NotificationRecord): Promise<void> {
  await addToList(K.notifIndex(notif.user_id), notif.id, K.notif(notif.user_id, notif.id), notif);
}
