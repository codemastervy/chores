/**
 * A household chore rota. Each chore repeats every N days (counted from when it was last done, so a
 * late chore doesn't pile up) and rotates through the people it's shared between: whoever has done it
 * the fewest times goes next, ties broken by who did it longest ago.
 */

export interface Person {
  id: string;
  name: string;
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

/** When it's next due: N days after it was last done, or the day it was added. */
export const dueDate = (c: Chore, log: Done[]) => {
  const last = lastDone(c, log);
  return last ? addDays(last, c.everyDays) : c.created;
};

/** Whose turn: fewest times done (of this chore), then longest since they last did it, then list order. */
export function whoseTurn(c: Chore, people: Person[], log: Done[]): Person | null {
  const pool = people.filter((p) => !c.people.length || c.people.includes(p.id));
  if (!pool.length) return null;
  const mine = log.filter((d) => d.choreId === c.id);
  const stat = (p: Person) => {
    const done = mine.filter((d) => d.personId === p.id);
    return { n: done.length, last: done.reduce((m, d) => (d.date > m ? d.date : m), '') };
  };
  return [...pool].sort((a, b) => {
    const x = stat(a);
    const y = stat(b);
    return x.n - y.n || x.last.localeCompare(y.last) || pool.indexOf(a) - pool.indexOf(b);
  })[0]!;
}

/**
 * Who does each chore on one day, spreading the load: anyone within one turn of the fairest choice for a
 * chore can take it, and of those it goes to whoever has the fewest chores that day (then the usual order).
 * Chores shared by fewer people are placed first, since they have less room to move.
 */
export function assignDay(due: Chore[], people: Person[], log: Done[]): Map<string, Person | null> {
  const load = new Map<string, number>();
  const out = new Map<string, Person | null>();
  const pool = (c: Chore) => people.filter((p) => !c.people.length || c.people.includes(p.id));
  for (const c of [...due].sort((a, b) => pool(a).length - pool(b).length)) {
    const ps = pool(c);
    if (!ps.length) {
      out.set(c.id, null);
      continue;
    }
    const mine = log.filter((d) => d.choreId === c.id);
    const n = (p: Person) => mine.filter((d) => d.personId === p.id).length;
    const min = Math.min(...ps.map(n));
    const fair = whoseTurn(c, people, log)!;
    const pick = ps
      .filter((p) => n(p) <= min + 1)
      .sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || (a.id === fair.id ? -1 : b.id === fair.id ? 1 : 0) || n(a) - n(b) || ps.indexOf(a) - ps.indexOf(b))[0]!;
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
    const who = assignDay(due, people, sim);
    for (const c of due) {
      const person = who.get(c.id) ?? null;
      days[i]!.items.push({ chore: c, person });
      if (person) sim.push({ id: `sim-${c.id}-${d}`, choreId: c.id, personId: person.id, date: d, pay: 0 });
    }
  }
  return days;
}
