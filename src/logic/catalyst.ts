import type { AssetKind } from './types';

const HOUR_MS = 3_600_000;
const WINDOW_MS = 24 * HOUR_MS;

export type NewsItem = {
  title: string;
  outlet: string;
  url: string;
  publishedAt: number;
  /** Set for SEC 8-K filings, which are about the company by definition. */
  filingItems?: string[];
};

export type Topic =
  | 'earnings'
  | 'deal'
  | 'regulation'
  | 'analyst'
  | 'leadership'
  | 'capital'
  | 'product'
  | 'crypto'
  | 'supply'
  | 'macro'
  | 'market';

export type Catalyst = { headline: NewsItem; corroboration: NewsItem | null; topic: Topic };

export type CatalystQuery = {
  kind: AssetKind;
  /** Names headlines use for the asset, such as `Alphabet` and `Google`. */
  names: string[];
  /** Exchange ticker, when headlines use one. */
  ticker: string | null;
  changePct: number;
  /** When the move happened: the last trade, which is before now while markets are closed. */
  movedAt: number;
  now: number;
};

type TopicRule = { topic: Topic; weight: number; pattern: RegExp; kinds?: AssetKind[] };

const TOPICS: TopicRule[] = [
  { topic: 'earnings', weight: 5, kinds: ['stock'], pattern: /\b(earnings|quarterly|q[1-4]|results|revenue|profits?|guidance|eps|sales (beat|miss|jump|fall|rise))\b/i },
  { topic: 'deal', weight: 5, pattern: /\b(acqui\w+|merg\w+|buyout|takeover|to buy|stake|deal|contract|partner\w*|agreement|awarded|order from)\b/i },
  { topic: 'regulation', weight: 5, pattern: /\b(fda|approv\w+|sec|doj|ftc|antitrust|lawsuit|sue[sd]?|probe|investigat\w+|ruling|court|judge|fined|ban(ned|s)?|tariffs?|sanctions?|recall\w*)\b/i },
  { topic: 'supply', weight: 5, kinds: ['commodity'], pattern: /\b(opec\+?|inventor(y|ies)|stockpiles?|supply|output|production|strikes?|ceasefire|war|attacks?|storm|weather|cold|freeze|iran|russia|hormuz)\b/i },
  { topic: 'crypto', weight: 5, kinds: ['crypto'], pattern: /\b(hack\w*|exploit\w*|listing|lists|delist\w*|etf|mainnet|halving|unlocks?|airdrop|staking|treasury|upgrade)\b/i },
  { topic: 'macro', weight: 4, kinds: ['commodity', 'crypto', 'etf'], pattern: /\b(fed|fomc|rate (cut|hike)s?|inflation|cpi|jobs report|payrolls|dollar|yields?|liquidations?)\b/i },
  { topic: 'analyst', weight: 4, kinds: ['stock'], pattern: /\b(upgrade[sd]?|downgrade[sd]?|price target|initiat\w+|overweight|underweight|outperform)\b/i },
  { topic: 'leadership', weight: 4, kinds: ['stock'], pattern: /\b(ceo|cfo|chair(man|woman)?)\b.*\b(resign\w*|steps? down|depart\w*|named|appoint\w*|fired|ousted|replace\w*)\b/i },
  { topic: 'capital', weight: 4, kinds: ['stock'], pattern: /\b(offering|buyback|repurchase|dividend|stock split|convertible|layoffs?|restructur\w+|bankrupt\w*|index inclusion|joins? (the )?s&p)\b/i },
  { topic: 'product', weight: 4, kinds: ['stock'], pattern: /\b(launch\w*|unveil\w*|trial (data|results)|breakthrough|delivery|deliveries|shipments?)\b/i },
];

const UP = /\b(surg\w+|soar\w*|jump\w*|rall(y|ies|ied|ying)|climb\w*|rises?|rising|rose|gain(s|ed|ing)?|pops?|popped|rockets?|rocketed|spik\w+|higher|advanc\w+|rebound\w*|up \d)\b/i;
const DOWN = /\b(plung\w+|drop\w*|falls?|falling|fell|sinks?|sank|tumbl\w+|slid(e|es|ing)?|slump\w*|crash\w*|lower|down \d|dips?|dipped|slip(s|ped)?|declin\w+|sell-?off)\b/i;
/** A stated cause: "soars 8% as Bitcoin rebounds", but not "rises on Thursday" or "leads as 52 assets advance". */
const CAUSE =
  /\b(as(?! \d)|after|on(?! (mon|tues|wednes|thurs|fri|satur|sun|christmas|new year|today|the day))|amid|following|thanks to)\b/i;

const NOISE =
  /(price prediction|price forecast|should you buy|stocks? to (buy|watch|ride)|what you should know|stock price,|price today|rate today|live today|options? chain|quotes? (&|and) news|coin of the day|\bvs\.?\s|- page \d|\?)/i;

/** Sites that generate a headline for every price change, without reporting. */
const AUTOMATED = /kalkine|marketbeat|gurufocus|stockinvest|traders union|coincodex|coinmarketcap|mexc|biggo|moomoo|simply wall/i;

const FILING_TOPICS: Record<string, Topic> = {
  '1.01': 'deal',
  '1.03': 'capital',
  '2.01': 'deal',
  '2.02': 'earnings',
  '3.01': 'regulation',
  '5.02': 'leadership',
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function mentions(title: string, { names, ticker }: CatalystQuery): boolean {
  if (ticker && ticker.length > 1 && new RegExp(`\\b${escape(ticker)}\\b`).test(title)) return true;
  return names.some((name) => new RegExp(`(^|\\W)${escape(name)}(\\W|$)`, 'i').test(title));
}

type Candidate = { item: NewsItem; topic: Topic; weight: number; directed: boolean };

function classify(item: NewsItem, query: CatalystQuery): Candidate | null {
  if (item.filingItems) {
    const topic = item.filingItems.map((code) => FILING_TOPICS[code]).find((found) => found !== undefined);
    return topic ? { item, topic, weight: topic === 'earnings' ? 5 : 4, directed: false } : null;
  }
  if (AUTOMATED.test(item.outlet) || NOISE.test(item.title) || !mentions(item.title, query)) return null;

  const [same, opposite] = query.changePct >= 0 ? [UP, DOWN] : [DOWN, UP];
  const directed = same.test(item.title);
  if (!directed && opposite.test(item.title)) return null;

  const rule = TOPICS.find(({ kinds, pattern }) => (!kinds || kinds.includes(query.kind)) && pattern.test(item.title));
  if (rule) return { item, topic: rule.topic, weight: rule.weight, directed };
  return directed && CAUSE.test(item.title) ? { item, topic: 'market', weight: 4, directed } : null;
}

const STOPWORDS = new Set(
  'the a an and or of to in on for as at by with after from is are its it this that why what stock stocks shares share price today says new up down more than inc corp'.split(' '),
);

function keywords(title: string, names: string[]): Set<string> {
  const own = new Set(names.join(' ').toLowerCase().split(/\W+/));
  const words = title.toLowerCase().split(/[^a-z0-9$]+/);
  return new Set(
    words.filter((word) => word.length > 2 && !STOPWORDS.has(word) && !own.has(word) && !UP.test(word) && !DOWN.test(word)),
  );
}

const normalize = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Portals republish other outlets' stories, so prefer the original outlet and never count both. */
const isPortal = (outlet: string) => /yahoo|msn/i.test(outlet);

function dropReprints(items: NewsItem[]): NewsItem[] {
  const byTitle = new Map<string, NewsItem>();
  for (const item of items) {
    const key = normalize(item.title);
    const seen = byTitle.get(key);
    if (!seen || (isPortal(seen.outlet) && !isPortal(item.outlet))) byTitle.set(key, item);
  }
  return [...byTitle.values()];
}

function sameStory(a: Candidate, b: Candidate, names: string[]): boolean {
  if (a.item.outlet === b.item.outlet || a.topic !== b.topic) return false;
  if (a.item.filingItems || b.item.filingItems) return true;
  const theirs = keywords(b.item.title, names);
  return [...keywords(a.item.title, names)].filter((word) => theirs.has(word)).length >= 2;
}

/**
 * Picks the headline that best explains a move, or null when nothing clearly does. A headline
 * qualifies when it names the asset, states a cause, and either matches the direction of the move
 * or is backed by a second outlet.
 */
export function findCatalyst(items: NewsItem[], query: CatalystQuery): Catalyst | null {
  const recent = items.filter(
    ({ publishedAt }) => Math.abs(publishedAt - query.movedAt) <= WINDOW_MS && publishedAt <= query.now,
  );
  const candidates = dropReprints(recent)
    .map((item) => classify(item, query))
    .filter((candidate) => candidate !== null);

  const scored = candidates
    .map((candidate) => {
      const recency = 3 * (1 - Math.abs(candidate.item.publishedAt - query.movedAt) / WINDOW_MS);
      const backing = candidates
        .filter((other) => sameStory(candidate, other, query.names))
        .sort((a, b) => Number(b.directed) - Number(a.directed) || b.item.publishedAt - a.item.publishedAt);
      const outlets = new Set(backing.map(({ item }) => item.outlet)).size;
      const score = candidate.weight + (candidate.directed ? 3 : 0) + recency + 2 * Math.min(outlets, 3);
      return { candidate, backing, score };
    })
    .filter(({ candidate, backing }) => candidate.directed || backing.length > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return null;
  const { candidate, backing } = scored[0];
  return { headline: candidate.item, corroboration: backing[0]?.item ?? null, topic: candidate.topic };
}
