// CoinGecko price feed — real API, no fake data.

// Map common tickers to CoinGecko coin IDs
const TICKER_MAP: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  TON: "the-open-network",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
  DOT: "polkadot",
  AVAX: "avalanche-2",
  MATIC: "matic-network",
  LINK: "chainlink",
  UNI: "uniswap",
  SHIB: "shiba-inu",
  LTC: "litecoin",
  ATOM: "cosmos",
  NEAR: "near",
  APT: "aptos",
  SUI: "sui",
  ARB: "arbitrum",
  OP: "optimism",
  PEPE: "pepe",
  FIL: "filecoin",
  AAVE: "aave",
  MKR: "maker",
  GRT: "the-graph",
  FET: "fetch-ai",
  RENDER: "render-token",
  INJ: "injective-protocol",
  SEI: "sei-network",
  IMX: "immutable-x",
  ALGO: "algorand",
  XLM: "stellar",
  HBAR: "hedera-hashgraph",
  ICP: "internet-computer",
  VET: "vechain",
  THETA: "theta-token",
  FTM: "fantom",
  CRV: "curve-dao-token",
  SNX: "havven",
};

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

export interface PriceResult {
  ticker: string;
  coin_id: string;
  display_name: string;
  price_usd: number;
  change_24h: number;
}

// ─── Coin name lookup (for display) ──────────────────────────────────
const DISPLAY_NAMES: Record<string, string> = {
  bitcoin: "Bitcoin",
  ethereum: "Ethereum",
  "the-open-network": "Toncoin",
  solana: "Solana",
  binancecoin: "BNB",
  ripple: "XRP",
  cardano: "Cardano",
  dogecoin: "Dogecoin",
  polkadot: "Polkadot",
  "avalanche-2": "Avalanche",
  "matic-network": "Polygon",
  chainlink: "Chainlink",
  uniswap: "Uniswap",
  "shiba-inu": "Shiba Inu",
  litecoin: "Litecoin",
  cosmos: "Cosmos",
  near: "NEAR Protocol",
  aptos: "Aptos",
  sui: "Sui",
  arbitrum: "Arbitrum",
  optimism: "Optimism",
  pepe: "Pepe",
  filecoin: "Filecoin",
  aave: "Aave",
  maker: "Maker",
  "the-graph": "The Graph",
  "fetch-ai": "Fetch.ai",
  "render-token": "Render",
  "injective-protocol": "Injective",
  "sei-network": "Sei",
  "immutable-x": "Immutable X",
  algorand: "Algorand",
  stellar: "Stellar",
  "hedera-hashgraph": "Hedera",
  "internet-computer": "Internet Computer",
  vechain: "VeChain",
  theta: "Theta",
  fantom: "Fantom",
  "curve-dao-token": "Curve",
  havven: "Synthetix",
};

// ─── Resolved coin IDs cache ─────────────────────────────────────────
const resolvedIds = new Map<string, string>();

async function resolveTicker(ticker: string): Promise<string | null> {
  const upper = ticker.toUpperCase();
  // Check static map first
  if (TICKER_MAP[upper]) return TICKER_MAP[upper];
  // Check cache
  if (resolvedIds.has(upper)) return resolvedIds.get(upper)!;
  // Search CoinGecko
  try {
    const resp = await fetch(`${COINGECKO_BASE}/search?query=${encodeURIComponent(ticker)}`);
    if (!resp.ok) return null;
    const data = (await resp.json()) as { coins?: Array<{ id: string; symbol: string }> };
    if (!data.coins?.length) return null;
    // Find exact symbol match
    const match = data.coins.find((c) => c.symbol.toUpperCase() === upper);
    if (match) {
      resolvedIds.set(upper, match.id);
      return match.id;
    }
    // Fallback to first result
    resolvedIds.set(upper, data.coins[0].id);
    return data.coins[0].id;
  } catch {
    return null;
  }
}

// ─── Price fetching ───────────────────────────────────────────────────
export async function fetchPrices(tickers: string[]): Promise<PriceResult[]> {
  if (!tickers.length) return [];
  const coinIds = new Map<string, string>();
  for (const t of tickers) {
    const id = await resolveTicker(t);
    if (id) coinIds.set(t.toUpperCase(), id);
  }
  if (!coinIds.size) return [];

  const idsParam = [...new Set(coinIds.values())].join(",");
  try {
    const resp = await fetch(
      `${COINGECKO_BASE}/simple/price?ids=${idsParam}&vs_currencies=usd&include_24hr_change=true`,
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as Record<string, { usd?: number; usd_24h_change?: number }>;
    const results: PriceResult[] = [];
    for (const [ticker, coinId] of coinIds) {
      const info = data[coinId];
      if (info?.usd != null) {
        results.push({
          ticker,
          coin_id: coinId,
          display_name: DISPLAY_NAMES[coinId] ?? ticker,
          price_usd: info.usd,
          change_24h: info.usd_24h_change ?? 0,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchSinglePrice(ticker: string): Promise<PriceResult | null> {
  const results = await fetchPrices([ticker]);
  return results[0] ?? null;
}

/** Resolve a ticker to its CoinGecko ID. */
export async function resolveCoinId(ticker: string): Promise<string | null> {
  return resolveTicker(ticker);
}

/** Get display name for a coin ID. */
export function getDisplayName(coinId: string): string {
  return DISPLAY_NAMES[coinId] ?? coinId;
}
