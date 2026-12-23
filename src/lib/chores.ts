/**
 * A household chore rota. Each chore repeats every N days (counted from when it was last done, so a
 * late chore doesn't pile up) and rotates through the people it's shared between: whoever has done it
 * the fewest times goes next, ties broken by who did it longest ago.
 */

export interface Person {
  id: string;
  name: string;
  /** Day they were added. Turns are counted from here, so a newcomer doesn't get every job until they catch up. */
  joined?: string;
  /** Last day away: skipped in the rotation until then, and not made to catch up afterwards. */
  awayUntil?: string;
}

export interface Chore {
  id: string;
  name: string;
  everyDays: number;
  /** People who share it; empty = anyone. */
  people: string[];
  /** Pocket money for doing it, in cents (0 = none). */
  pay: number;
  /** Rough effort, for fairness stats: minutes. */
  minutes: number;
  created: string;
  /** Set weekdays (0 = Sunday) instead of every N days, for things like bin day. */
  days?: number[];
  /** Day the list of people last changed; turns are counted from here. */
  since?: string;
  /** "Not needed" on this day: counts as done for the schedule, but nobody gets a turn or pay. */
  skipped?: string;
}

export interface Done {
  id: string;
  choreId: string;
  personId: string;
  date: string;
  pay: number;
}

/** Money handed over, clearing what someone has earned. */
export interface Payout {
  id: string;
  personId: string;
  amount: number;
  date: string;
}

export const parse = (k: string) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
export const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (k: string, n: number) => {
  const d = parse(k);
  d.setDate(d.getDate() + n);
  return key(d);
};
export const between = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);

export const lastDone = (c: Chore, log: Done[]) => log.filter((d) => d.choreId === c.id).reduce<string | null>((m, d) => (m && m >= d.date ? m : d.date), null);

/** When it's next due: N days (or the next set weekday) after it was last done or skipped, or from the day it was added. */
export const dueDate = (c: Chore, log: Done[]) => {
  const done = lastDone(c, log);
  const last = c.skipped && (!done || c.skipped > done) ? c.skipped : done;
  if (c.days?.length) {
    let d = last ? addDays(last, 1) : c.created;
    while (!c.days.includes(parse(d).getDay())) d = addDays(d, 1);
    return d;
  }
  return last ? addDays(last, c.everyDays) : c.created;
};

export const isAway = (p: Person, on: string) => !!p.awayUntil && p.awayUntil >= on;

/**
 * People who can take a chore on a day, with how many turns each has had. Turns only count from when the
 * group last changed (someone joined, came back, or the chore was shared differently), so nobody new has
 * to "catch up" on turns from before their time.
 */
function turns(c: Chore, people: Person[], log: Done[], on: string) {
  const pool = people.filter((p) => (!c.people.length || c.people.includes(p.id)) && !isAway(p, on));
  const from = pool.reduce((m, p) => [m, p.joined ?? '', p.awayUntil ? addDays(p.awayUntil, 1) : ''].sort().at(-1)!, c.since ?? '');
  const mine = log.filter((d) => d.choreId === c.id);
  const n = new Map(pool.map((p) => [p.id, mine.filter((d) => d.personId === p.id && d.date >= from).length]));
  const last = new Map(pool.map((p) => [p.id, mine.reduce((m, d) => (d.personId === p.id && d.date > m ? d.date : m), '')]));
  return { pool, n: (p: Person) => n.get(p.id)!, last: (p: Person) => last.get(p.id)! };
}

/** Whose turn: fewest times done (of this chore), then longest since they last did it, then list order. */
export function whoseTurn(c: Chore, people: Person[], log: Done[], on = key(new Date())): Person | null {
  const { pool, n, last } = turns(c, people, log, on);
  return [...pool].sort((a, b) => n(a) - n(b) || last(a).localeCompare(last(b)) || pool.indexOf(a) - pool.indexOf(b))[0] ?? null;
}

/**
 * Who does each chore on one day, spreading the load: anyone within one turn of the fairest choice for a
 * chore can take it, and of those it goes to whoever has the fewest chores that day (then the usual order).
 * Chores shared by fewer people are placed first, since they have less room to move.
 */
export function assignDay(due: Chore[], people: Person[], log: Done[], on = key(new Date())): Map<string, Person | null> {
  const load = new Map<string, number>();
  const out = new Map<string, Person | null>();
  const all = due.map((c) => ({ c, ...turns(c, people, log, on) })).sort((a, b) => a.pool.length - b.pool.length);
  for (const { c, pool, n } of all) {
    if (!pool.length) {
      out.set(c.id, null);
      continue;
    }
    const min = Math.min(...pool.map(n));
    const fair = whoseTurn(c, people, log, on)!;
    const pick = pool
      .filter((p) => n(p) <= min + 1)
      .sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || (a.id === fair.id ? -1 : b.id === fair.id ? 1 : 0) || n(a) - n(b) || pool.indexOf(a) - pool.indexOf(b))[0]!;
    out.set(c.id, pick);
    load.set(pick.id, (load.get(pick.id) ?? 0) + 1);
  }
  return out;
}

export type Status = 'overdue' | 'today' | 'soon' | 'later';
export function status(c: Chore, log: Done[], today: string): { status: Status; days: number; due: string } {
  const due = dueDate(c, log);
  const days = between(today, due);
  return { status: days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 2 ? 'soon' : 'later', days, due };
}

/** Earned minus paid out, per person. */
export function owed(people: Person[], log: Done[], payouts: Payout[]): Record<string, number> {
  const o: Record<string, number> = Object.fromEntries(people.map((p) => [p.id, 0]));
  for (const d of log) o[d.personId] = (o[d.personId] ?? 0) + d.pay;
  for (const p of payouts) o[p.personId] = (o[p.personId] ?? 0) - p.amount;
  return o;
}

/** Days in a row, ending today or yesterday, on which someone did at least one chore. */
export function streak(personId: string, log: Done[], today: string) {
  const days = new Set(log.filter((d) => d.personId === personId).map((d) => d.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  for (; days.has(d); d = addDays(d, -1)) n++;
  return n;
}

/** Chores done and minutes of effort per person since a date, for the fairness chart. */
export function effort(people: Person[], chores: Chore[], log: Done[], since: string) {
  const mins = new Map(chores.map((c) => [c.id, c.minutes]));
  return people.map((p) => {
    const mine = log.filter((d) => d.personId === p.id && d.date >= since);
    return { person: p, count: mine.length, minutes: mine.reduce((s, d) => s + (mins.get(d.choreId) ?? 0), 0) };
  });
}

/** The next 7 days: which chores fall due on each, and who's expected to do them (projecting the rotation). */
export function week(chores: Chore[], people: Person[], log: Done[], today: string) {
  const sim = [...log];
  const days: { date: string; items: { chore: Chore; person: Person | null }[] }[] = Array.from({ length: 7 }, (_, i) => ({ date: addDays(today, i), items: [] }));
  for (let i = 0; i < 7; i++) {
    const d = days[i]!.date;
    // overdue chores show on today only
    const due = chores.filter((c) => dueDate(c, sim) <= d && (i === 0 || dueDate(c, sim) >= d));
    const who = assignDay(due, people, sim, d);
    for (const c of due) {
      const person = who.get(c.id) ?? null;
      days[i]!.items.push({ chore: c, person });
      sim.push({ id: `sim-${c.id}-${d}`, choreId: c.id, personId: person?.id ?? '', date: d, pay: 0 });
    }
  }
  return days;
}
