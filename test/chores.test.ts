import { describe, expect, it } from 'vitest';
import { addDays, assignDay, dueDate, effort, owed, status, streak, week, whoseTurn, type Chore, type Done, type Person } from '../src/lib/chores';
import { validate } from '../src/lib/store';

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

describe('people coming and going', () => {
  const log = Array.from({ length: 10 }, (_, i) => did('bins', i % 2 ? 'b' : 'a', addDays('2026-11-01', i)));
  it("doesn't make a newcomer catch up on turns from before their time", () => {
    const withNew = [people[0]!, people[1]!, { id: 'n', name: 'Nia', joined: '2026-11-20' }];
    expect(whoseTurn(chore(), withNew, log, T)?.id).toBe('n'); // never done it, so first...
    expect(whoseTurn(chore(), withNew, [...log, did('bins', 'n', '2026-11-21')], T)?.id).toBe('a'); // ...but only once
  });
  it('skips someone who is away, without a backlog when they return', () => {
    const away = [people[0]!, { ...people[1]!, awayUntil: '2026-12-10' }];
    const one = [did('bins', 'a', '2026-12-01'), did('bins', 'a', '2026-12-05')];
    expect(whoseTurn(chore(), away, one, '2026-12-09')?.id).toBe('a');
    expect(whoseTurn(chore(), away, one, '2026-12-11')?.id).toBe('b');
    expect(whoseTurn(chore(), away, [...one, did('bins', 'b', '2026-12-12')], '2026-12-13')?.id).toBe('a');
  });
  it('says nobody when everyone is away', () => {
    expect(assignDay([chore()], [{ ...people[0]!, awayUntil: T }], [], T).get('bins')).toBeNull();
  });
  it('starts turns afresh when a chore is shared differently', () => {
    const c = chore({ people: ['a', 'c'], since: '2026-11-20' });
    expect(whoseTurn(c, people, [...log, did('bins', 'c', '2026-11-22')], T)?.id).toBe('a');
  });
});

describe('set days and skipping', () => {
  const bins = chore({ days: [2, 5], created: '2026-12-01' }); // Tuesday and Friday; 1 Dec 2026 is a Tuesday
  it('falls due on the next set day', () => {
    expect(dueDate(bins, [])).toBe('2026-12-01');
    expect(dueDate(bins, [did('bins', 'a', '2026-12-01')])).toBe('2026-12-04');
    expect(dueDate(bins, [did('bins', 'a', '2026-12-04')])).toBe('2026-12-08');
    expect(dueDate(bins, [did('bins', 'a', '2026-12-05')])).toBe('2026-12-08'); // a day late: still bin day on Tuesday
  });
  it('"not needed" moves it on without giving anyone a turn', () => {
    const c = chore({ skipped: T });
    expect(dueDate(c, [did('bins', 'a', '2026-11-27')])).toBe(addDays(T, 7));
    expect(dueDate(c, [did('bins', 'a', '2026-12-06')])).toBe('2026-12-13'); // a newer turn wins
  });
  it('shows in the week even when nobody is free to do it', () => {
    const w = week([chore({ everyDays: 1, created: T })], [{ ...people[0]!, awayUntil: '2026-12-31' }], [], T);
    expect(w.map((d) => d.items.length)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });
});

describe('streaks', () => {
  it('counts days in a row, and today is allowed to be still to come', () => {
    const log = [did('bins', 'a', T), did('bins', 'a', addDays(T, -1)), did('bins', 'a', addDays(T, -3)), did('bins', 'b', addDays(T, -1))];
    expect(streak('a', log, T)).toBe(2);
    expect(streak('b', log, T)).toBe(1);
    expect(streak('c', log, T)).toBe(0);
  });
});

describe('backups', () => {
  const good = { people, chores: [chore()], log: [did('bins', 'a', T)] };
  it('fills in what an older backup lacks', () => {
    expect(validate(good)).toMatchObject({ version: 1, payouts: [], chores: [{ id: 'bins', everyDays: 7 }] });
  });
  it('refuses what it cannot use and repairs the rest', () => {
    expect(() => validate({ people: [] })).toThrow("isn't a Chores backup");
    expect(() => validate({ ...good, people: [{ id: 1 }] })).toThrow('damaged');
    expect(() => validate({ ...good, chores: [{ ...chore(), created: 'soon' }] })).toThrow('damaged');
    const d = validate({ ...good, chores: [{ ...chore(), everyDays: 0, days: [9, 'x', 2] }], log: [null, { id: 'x' }, did('bins', 'a', T)] });
    expect(d.chores[0]).toMatchObject({ everyDays: 7, days: [2] }); // everyDays 0 would never move on
    expect(d.log).toHaveLength(1);
  });
});
