export type MarketStatus = 'PRE-MARKET' | 'U.S. MARKETS OPEN' | 'AFTER-HOURS' | 'OVERNIGHT' | 'U.S. MARKETS CLOSED';

export type SessionHours = {
  pre: { start: number; end: number };
  regular: { start: number; end: number };
  post: { start: number; end: number };
};

const WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' });
const CLOCK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const minutesNow = (now: number) => {
  const [hour, minute] = CLOCK.format(now).split(':').map(Number);
  return hour * 60 + minute;
};

/** Fallback when Yahoo has not yet given the session windows. Holidays still need those windows. */
export function statusFromClock(now: number): MarketStatus {
  const day = WEEKDAY.format(now);
  const minutes = minutesNow(now);
  if (overnightClock(day, minutes)) return 'OVERNIGHT';
  if (day === 'Sat' || day === 'Sun') return 'U.S. MARKETS CLOSED';
  if (minutes >= 4 * 60 && minutes < 9 * 60 + 30) return 'PRE-MARKET';
  if (minutes >= 9 * 60 + 30 && minutes < 16 * 60) return 'U.S. MARKETS OPEN';
  if (minutes >= 16 * 60 && minutes < 20 * 60) return 'AFTER-HOURS';
  return 'U.S. MARKETS CLOSED';
}

/** Blue Ocean overnight runs 8 PM–4 AM ET, Sunday through Thursday. */
function overnightClock(day: string, minutes: number): boolean {
  if (minutes >= 20 * 60) return day !== 'Fri' && day !== 'Sat';
  if (minutes < 4 * 60) return day !== 'Sat' && day !== 'Sun';
  return false;
}

const inWindow = (now: number, window: { start: number; end: number }) => now >= window.start && now < window.end;

/** Prefers Yahoo’s session windows, which already skip weekends and exchange holidays. */
export function usMarketStatus(now: number, session?: SessionHours | null): MarketStatus {
  if (!session) return statusFromClock(now);
  if (inWindow(now, session.regular)) return 'U.S. MARKETS OPEN';
  if (inWindow(now, session.pre)) return 'PRE-MARKET';
  if (inWindow(now, session.post)) return 'AFTER-HOURS';
  return statusFromClock(now) === 'OVERNIGHT' ? 'OVERNIGHT' : 'U.S. MARKETS CLOSED';
}
