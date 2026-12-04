import { describe, expect, it } from 'vitest';
import { addDays, assignDay, dueDate, effort, owed, status, week, whoseTurn, type Chore, type Done, type Person } from '../src/lib/chores';

const T = '2026-12-04';
const people: Person[] = [
  { id: 'a', name: 'Aroha' },
  { id: 'b', name: 'Ben' },
  { id: 'c', name: 'Cass' },
];
const chore = (p: Partial<Chore> = {}): Chore => ({ id: 'bins', name: 'Bins', everyDays: 7, people: [], pay: 200, minutes: 5, created: '2026-11-01', ...p });
const did = (choreId: string, personId: string, date: string, pay = 200): Done => ({ id: `${choreId}${personId}${date}`, choreId, personId, date, pay });

describe('due dates', () => {
  it('count from when it was last done, so a late chore does not pile up', () => {
    expect(dueDate(chore(), [])).toBe('2026-11-01');
    expect(dueDate(chore(), [did('bins', 'a', '2026-11-20'), did('bins', 'b', '2026-11-28')])).toBe('2026-12-05');
  });
  it('say how urgent', () => {
    expect(status(chore(), [did('bins', 'a', '2026-11-25')], T)).toEqual({ status: 'overdue', days: -2, due: '2026-12-02' });
    expect(status(chore(), [did('bins', 'a', '2026-11-27')], T).status).toBe('today');
    expect(status(chore(), [did('bins', 'a', '2026-11-29')], T).status).toBe('soon');
    expect(status(chore(), [did('bins', 'a', T)], T).status).toBe('later');
  });
});

describe('rotation', () => {
  it('goes to whoever has done it least, then longest ago', () => {
    expect(whoseTurn(chore(), people, [])?.id).toBe('a');
    expect(whoseTurn(chore(), people, [did('bins', 'a', '2026-11-01')])?.id).toBe('b');
    expect(whoseTurn(chore(), people, [did('bins', 'a', '2026-11-01'), did('bins', 'b', '2026-11-08'), did('bins', 'c', '2026-11-15')])?.id).toBe('a');
    // someone covered twice in a row: the other two catch up
    expect(whoseTurn(chore(), people, [did('bins', 'a', '2026-11-01'), did('bins', 'a', '2026-11-08')])?.id).toBe('b');
  });
  it('only among the people it is shared with', () => {
    expect(whoseTurn(chore({ people: ['b', 'c'] }), people, [did('bins', 'b', '2026-11-01')])?.id).toBe('c');
    expect(whoseTurn(chore({ people: ['zzz'] }), people, [])).toBeNull();
  });
});

describe('spreading a day', () => {
  it("doesn't give one person everything when they're behind on all of it", () => {
    const cs = ['dishes', 'cat', 'bins'].map((id) => chore({ id, people: ['a', 'b'] }));
    // b is one behind on every chore
    const log = cs.map((c) => did(c.id, 'a', '2026-11-01'));
    const who = assignDay(cs, people, log);
    expect([...who.values()].filter((p) => p?.id === 'b').length).toBe(2);
    expect([...who.values()].filter((p) => p?.id === 'a').length).toBe(1);
  });
  it('but never lets anyone fall two turns behind', () => {
    const c = chore({ people: ['a', 'b'] });
    const who = assignDay([c], people, [did('bins', 'a', '2026-11-01'), did('bins', 'a', '2026-11-08')]);
    expect(who.get('bins')?.id).toBe('b');
  });
});

describe('the week ahead', () => {
  it('projects who does what as chores come round', () => {
    const daily = chore({ id: 'dishes', name: 'Dishes', everyDays: 1, created: T });
    const w = week([daily], people, [], T);
    expect(w.map((d) => d.items.map((i) => i.person?.name).join())).toEqual(['Aroha', 'Ben', 'Cass', 'Aroha', 'Ben', 'Cass', 'Aroha']);
  });
  it('shows an overdue chore once, on today', () => {
    const w = week([chore()], people, [did('bins', 'a', '2026-11-20')], T);
    expect(w[0]!.items).toHaveLength(1);
    expect(w.slice(1).flatMap((d) => d.items)).toHaveLength(0);
  });
});

describe('pocket money and fairness', () => {
  it('earned minus paid', () => {
    expect(owed(people, [did('bins', 'a', T), did('bins', 'a', addDays(T, -7)), did('bins', 'b', T, 0)], [{ id: 'p', personId: 'a', amount: 300, date: T }])).toEqual({ a: 100, b: 0, c: 0 });
  });
  it('counts effort', () => {
    const e = effort(people, [chore(), chore({ id: 'vac', minutes: 30 })], [did('bins', 'a', T), did('vac', 'a', T), did('vac', 'b', '2026-10-01')], '2026-11-04');
    expect(e.map((x) => [x.person.id, x.count, x.minutes])).toEqual([
      ['a', 2, 35],
      ['b', 0, 0],
      ['c', 0, 0],
    ]);
  });
});
