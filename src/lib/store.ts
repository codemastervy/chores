import { type Chore, type Done, type Payout, type Person } from "./chores";
import { usePersisted } from "./persist";

export interface Data {
  version: 1;
  people: Person[];
  chores: Chore[];
  log: Done[];
  payouts: Payout[];
}
export const empty = (): Data => ({
  version: 1,
  people: [],
  chores: [],
  log: [],
  payouts: [],
});

const isDay = (x: unknown): x is string => {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const t = new Date(`${x}T00:00:00Z`);
  return !Number.isNaN(+t) && t.toISOString().startsWith(x);
};
const num = (x: unknown, min: number, otherwise: number) =>
  typeof x === "number" && Number.isFinite(x) && x >= min ? Math.round(x) : otherwise;
const strings = (x: unknown) =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : [];

/** Checks a backup (or what's stored) piece by piece. Throws a readable error if it can't be used. */
export function validate(x: unknown): Data {
  const d = x as Partial<Data> | null;
  if (!d || !Array.isArray(d.people) || !Array.isArray(d.chores) || !Array.isArray(d.log))
    throw new Error("That file isn't a Chores backup.");
  const people = d.people.map((p): Person => {
    if (typeof p?.id !== "string" || typeof p.name !== "string") throw new Error("A person in that file is damaged.");
    return {
      id: p.id,
      name: p.name,
      ...(isDay(p.joined) ? { joined: p.joined } : {}),
      ...(isDay(p.awayUntil) ? { awayUntil: p.awayUntil } : {}),
    };
  });
  const chores = d.chores.map((c): Chore => {
    if (typeof c?.id !== "string" || typeof c.name !== "string" || !isDay(c.created)) throw new Error("A chore in that file is damaged.");
    const days = Array.isArray(c.days) ? [...new Set(c.days)].filter((n) => Number.isInteger(n) && n >= 0 && n <= 6) : [];
    return {
      id: c.id,
      name: c.name,
      created: c.created,
      everyDays: num(c.everyDays, 1, 7),
      people: strings(c.people),
      pay: num(c.pay, 0, 0),
      minutes: num(c.minutes, 0, 0),
      ...(days.length ? { days } : {}),
      ...(isDay(c.since) ? { since: c.since } : {}),
      ...(isDay(c.skipped) ? { skipped: c.skipped } : {}),
    };
  });
  return {
    version: 1,
    people,
    chores,
    log: d.log
      .filter((l) => typeof l?.id === "string" && typeof l.choreId === "string" && typeof l.personId === "string" && isDay(l.date))
      .map((l) => ({ ...l, pay: num(l.pay, 0, 0) })),
    payouts: (Array.isArray(d.payouts) ? d.payouts : []).filter(
      (p) => typeof p?.id === "string" && typeof p.personId === "string" && isDay(p.date) && Number.isFinite(p.amount),
    ),
  };
}

export const useData = () => usePersisted("chores.v1", validate, empty);
