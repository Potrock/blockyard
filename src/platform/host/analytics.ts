import type { DatabaseSync } from 'node:sqlite';
import type { GameDay, PlayMetrics, Retention } from '../analytics';
const day = 86400;
const date = (at: number) => new Date(at * 1000).toISOString().slice(0, 10);

/** Aggregate inside SQLite. The resulting report contains no account IDs or
 * per-session timestamps. Time windows use UTC dates, including on DST changes. */
export function playMetrics(db: DatabaseSync, game: string, time: number): PlayMetrics {
  const today = Math.floor(time / day) * day, start = today - 29 * day;
  const buckets = db.prepare(`SELECT date(started, 'unixepoch') AS day, COUNT(*) AS plays,
    COUNT(DISTINCT account) AS signedIn, SUM(account IS NULL) AS guests, SUM(seconds) AS seconds
    FROM plays WHERE game=? AND started BETWEEN ? AND ? GROUP BY day`).all(game, start, time) as unknown as GameDay[];
  const byDate = new Map(buckets.map((b) => [b.day, b]));
  const days = Array.from({ length: 30 }, (_, i) => {
    const key = date(start + i * day);
    return byDate.get(key) ?? { day: key, plays: 0, signedIn: 0, guests: 0, seconds: 0 };
  });
  // The first day we have on record in the rolling 90 days. Restrict the
  // cohort to the last 30 complete dates and allow all of day N to elapse.
  const retention = db.prepare(`WITH
    active AS (SELECT DISTINCT account, CAST(started / 86400 AS INTEGER) AS d FROM plays
      WHERE game=? AND account IS NOT NULL AND started>=? AND started<?),
    arrivals AS (SELECT account, min(d) AS first FROM active GROUP BY account HAVING min(d)>=?),
    offsets(n) AS (VALUES(1),(7),(28))
    SELECT offsets.n AS day, count(arrivals.account) AS eligible, count(again.account) AS returned
    FROM offsets LEFT JOIN arrivals ON arrivals.first + offsets.n < ?
    LEFT JOIN active again ON again.account=arrivals.account AND again.d=arrivals.first+offsets.n
    GROUP BY offsets.n ORDER BY offsets.n`).all(game, today - 90 * day, today, today/day - 30, today/day) as unknown as Retention[];
  const sessions = db.prepare(`SELECT
    count(*) FILTER(WHERE seconds<60) AS under60,
    count(*) FILTER(WHERE seconds>=60 AND seconds<300) AS under300,
    count(*) FILTER(WHERE seconds>=300 AND seconds<900) AS under900,
    count(*) FILTER(WHERE seconds>=900 AND seconds<1800) AS under1800,
    count(*) FILTER(WHERE seconds>=1800) AS longer
    FROM plays WHERE game=? AND started BETWEEN ? AND ?`).get(game, start, time) as unknown as PlayMetrics['sessions'];
  const releases = db.prepare(`SELECT version, count(*) AS plays, SUM(seconds) AS seconds FROM plays
    WHERE game=? AND started BETWEEN ? AND ? GROUP BY version ORDER BY max(started) DESC, version LIMIT 30`)
    .all(game, start, time) as unknown as PlayMetrics['releases'];
  return { today: date(today), days, retention, sessions, releases };
}
