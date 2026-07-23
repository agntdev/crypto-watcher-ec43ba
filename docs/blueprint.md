# Crypto Watcher — Bot specification

**Archetype:** custom

**Voice:** professional and concise — write every user-facing message, button label, error, and empty state in this voice.

Personal crypto price monitoring bot with customizable alerts, on-demand price queries, and daily summaries. Users manage private watchlists with BTC/ETH/TON seeds, set price threshold and percent-move alerts with cooldowns, and control quiet hours. Owner dashboard tracks active users and top alerts.

> This is the complete contract for the bot. Implement EVERY entry point, flow, feature, integration, and edge case below. The completeness review checks the bot against this document after each build pass.

## Primary audience

- individual crypto traders
- crypto holders
- Telegram power users

## Success criteria

- Users maintain active watchlists with 3+ coins
- Daily summaries delivered to 70%+ of active users
- Alert rules trigger with <5% false positives
- Owner dashboard shows accurate 30-day alert rankings

## Entry points

Every feature must be reachable from the bot's command/button surface (button-first; only /start and /help are slash commands).

- **/start** (command, actor: user, command: /start) — Onboarding flow with privacy notice and watchlist seeding
- **/price** (command, actor: user, command: /price) — Query current prices for watchlist or specific ticker
- **Manage Watchlist** (button, actor: user, callback: watchlist:manage) — Add/remove coins with typo suggestions
- **Create Alert** (button, actor: user, callback: alert:create) — Configure threshold or percent-move alerts
- **Set Quiet Hours** (button, actor: user, callback: quiet:configure) — Schedule alert suppression periods
- **/dashboard** (command, actor: owner, command: /dashboard) — View active users and top 10 alerts (owner-only)

## Flows

### Onboarding
_Trigger:_ /start

1. Display privacy policy and default settings
2. Seed watchlist with BTC/ETH/TON
3. Prompt to add more coins via buttons or free text

_Data touched:_ User, WatchlistItem

### Alert Creation
_Trigger:_ alert:create

1. Select coin from watchlist or any ticker
2. Choose alert type (threshold/percent)
3. Configure parameters (price, direction, percent, window)
4. Set active status and cooldown period

_Data touched:_ AlertRule

### Price Query
_Trigger:_ /price

1. Parse ticker parameter or show full watchlist
2. Fetch current price with 24h change
3. Format response with USD values and percent change

_Data touched:_ WatchlistItem, PriceFeed

### Daily Summary
_Trigger:_ scheduled (user-local time)

1. Check for notable price moves since last summary
2. Format summary with current watchlist prices
3. Respect quiet hours suppression

_Data touched:_ NotificationRecord, User

## Data entities

Durable data (must survive a restart) uses the toolkit's persistent store, never in-memory maps.

- **User** _(retention: persistent)_ — Telegram user with privacy settings
  - fields: telegram_id, timezone, summary_time, quiet_hours_start, quiet_hours_end
- **WatchlistItem** _(retention: persistent)_ — User's tracked cryptocurrency
  - fields: user_id, ticker, display_name, fiat_currency
- **AlertRule** _(retention: persistent)_ — Active price alert configuration
  - fields: user_id, watchlist_item_id, alert_type, threshold_value, percent_value, time_window, active, last_fired
- **NotificationRecord** _(retention: persistent)_ — Delivered alert history
  - fields: user_id, rule_id, coin, old_price, new_price, percent_change, timestamp
- **OwnerDashboard** _(retention: persistent)_ — Aggregated metrics for bot owner
  - fields: active_users, top_alerts, last_30_days

## Integrations

- **Telegram** (required) — Bot API messaging and inline buttons
- **PriceFeedAPI** (required) — Cryptocurrency price data with retries
Call external APIs against their real contract (correct endpoints, ids, params); credentials from env. Do not fake responses.

## Owner controls

- View active user count
- See top 10 most-fired alerts
- Access raw alert data for analysis
- Configure global alert cooldown defaults

## Notifications

- Price threshold alerts with price deltas
- Percent move alerts with time window context
- Daily summary at user-chosen local time
- Quiet hours status reminders

## Permissions & privacy

- All user data is private and non-exportable
- Owner dashboard shows only aggregated metrics
- Watchlist items cannot be shared between users
- Price feed errors are logged but not exposed to users

## Edge cases

- Price feed outages with silent retries
- Time zone transitions during quiet hours
- Multiple alerts firing simultaneously
- User edits alert while it's in cooldown

## Required tests

- Alert creation with typo correction
- Daily summary during quiet hours
- Price query for non-watchlist ticker
- Owner dashboard refresh after 30-day window

## Assumptions

- Price feed API returns USD values by default
- Users understand crypto price volatility context
- Telegram message delivery is reliable and timely
