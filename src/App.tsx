import { useEffect, useState } from "react";
import {
  addDays,
  assignDay,
  effort,
  key,
  owed,
  parse,
  status,
  week,
  whoseTurn,
  type Chore,
  type Done,
  type Payout,
  type Person,
} from "./lib/chores";

interface Data {
  version: 1;
  people: Person[];
  chores: Chore[];
  log: Done[];
  payouts: Payout[];
}
const KEY = "chores.v1";
const empty: Data = {
  version: 1,
  people: [],
  chores: [],
  log: [],
  payouts: [],
};
const btn = "h-11 rounded-lg px-4 font-medium";
const primary = `${btn} bg-accent text-paper font-semibold`;
const ghost = `${btn} border border-line hover:border-accent`;
const field = "mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3";
const money = (c: number) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "NZD",
    currencyDisplay: "narrowSymbol",
  }).format(c / 100);
const EVERY: [number, string][] = [
  [1, "Every day"],
  [2, "Every 2 days"],
  [3, "Twice a week"],
  [7, "Every week"],
  [14, "Every fortnight"],
  [30, "Every month"],
  [90, "Every 3 months"],
];
const everyText = (n: number) =>
  EVERY.find(([d]) => d === n)?.[1] ?? `Every ${n} days`;

function validate(x: unknown): Data {
  const d = x as Data;
  if (
    !d ||
    !Array.isArray(d.people) ||
    !Array.isArray(d.chores) ||
    !Array.isArray(d.log)
  )
    throw new Error("That file isn't a Chores backup.");
  return { ...empty, ...d };
}
function useData() {
  const [data, setData] = useState<Data>(() => {
    try {
      return validate(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    } catch {
      return empty;
    }
  });
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data));
  }, [data]);
  return [data, setData] as const;
}
type SetData = ReturnType<typeof useData>[1];
function useToday() {
  const [t, setT] = useState(() => key(new Date()));
  useEffect(() => {
    const id = setInterval(() => setT(key(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);
  return t;
}

type Tab = "today" | "week" | "money" | "setup";

export function App() {
  const [data, setData] = useData();
  const today = useToday();
  const ready = data.people.length > 0 && data.chores.length > 0;
  const [tab, setTab] = useState<Tab>(ready ? "today" : "setup");
  const paying = data.chores.some((c) => c.pay > 0) || data.payouts.length > 0;
  return (
    <div className="mx-auto max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6 sm:pb-16">
      <header className="flex items-center justify-between gap-3 py-4">
        <h1 className="text-3xl font-bold tracking-tight">Chores</h1>
        <nav className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-line bg-card pb-[env(safe-area-inset-bottom)] sm:static sm:gap-1 sm:border-0 sm:bg-transparent sm:pb-0">
          {(["today", "week", "money", "setup"] as Tab[])
            .filter((t) => t !== "money" || paying)
            .map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`h-14 flex-1 px-3 text-sm font-medium capitalize sm:h-10 sm:flex-none sm:rounded-lg ${tab === t ? "text-accent sm:bg-accent-soft" : "text-muted hover:text-ink"}`}
              >
                {t}
              </button>
            ))}
        </nav>
      </header>
      {!ready && tab !== "setup" ? (
        <p className="text-muted">Add people and chores in Setup first.</p>
      ) : tab === "today" ? (
        <Today data={data} setData={setData} today={today} />
      ) : tab === "week" ? (
        <Week data={data} today={today} />
      ) : tab === "money" ? (
        <Money data={data} setData={setData} today={today} />
      ) : (
        <Setup
          data={data}
          setData={setData}
          today={today}
          onDone={() => setTab("today")}
        />
      )}
    </div>
  );
}

function Today({
  data,
  setData,
  today,
}: {
  data: Data;
  setData: SetData;
  today: string;
}) {
  const [undo, setUndo] = useState<Done | null>(null);
  const [view, setView] = useState<"chore" | "person">("person");
  const dueNow = data.chores.filter(
    (c) => status(c, data.log, today).days <= 0,
  );
  const assigned = assignDay(dueNow, data.people, data.log);
  const rows = data.chores
    .map((c) => ({
      c,
      s: status(c, data.log, today),
      who: assigned.has(c.id)
        ? assigned.get(c.id)!
        : whoseTurn(c, data.people, data.log),
    }))
    .sort((a, b) => a.s.days - b.s.days || a.c.name.localeCompare(b.c.name));
  const now = rows.filter((r) => r.s.days <= 0);
  const later = rows.filter((r) => r.s.days > 0);
  const name = (id: string) =>
    data.people.find((p) => p.id === id)?.name ?? "Someone";
  const mark = (c: Chore, personId: string) => {
    const d: Done = {
      id: crypto.randomUUID(),
      choreId: c.id,
      personId,
      date: today,
      pay: c.pay,
    };
    setData((x) => ({ ...x, log: [...x.log, d] }));
    setUndo(d);
    setTimeout(() => setUndo((u) => (u?.id === d.id ? null : u)), 6000);
  };
  const doneToday = data.log.filter((d) => d.date === today);
  const Row = ({ c, s, who }: (typeof rows)[number]) => (
    <li
      className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${s.status === "overdue" ? "border-late bg-late-soft" : "border-line bg-card"}`}
    >
      <span className="min-w-0 flex-1 basis-48">
        <span className="block font-medium">{c.name}</span>
        <span
          className={`text-sm ${s.status === "overdue" ? "font-medium text-late" : "text-muted"}`}
        >
          {s.status === "overdue"
            ? `${-s.days} day${s.days === -1 ? "" : "s"} late`
            : s.status === "today"
              ? "Due today"
              : `in ${s.days} day${s.days === 1 ? "" : "s"}`}
          {c.pay > 0 && ` · ${money(c.pay)}`}
        </span>
      </span>
      <span className="flex gap-2">
        {who && (
          <button
            onClick={() => mark(c, who.id)}
            className="h-10 rounded-lg bg-accent px-3 text-sm font-semibold text-paper"
          >
            {who.name} did it
          </button>
        )}
        <select
          value=""
          onChange={(e) => e.target.value && mark(c, e.target.value)}
          className="h-10 rounded-lg border border-line bg-card px-2 text-sm"
          aria-label={`Someone else did ${c.name}`}
        >
          <option value="">Someone else…</option>
          {data.people
            .filter((p) => p.id !== who?.id)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
      </span>
    </li>
  );
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted">
          {now.length ? `${now.length} to do today` : "Nothing due today."}
        </p>
        <div className="inline-flex rounded-lg border border-line p-1 text-sm">
          {(["person", "chore"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`h-8 rounded-md px-3 ${view === v ? "bg-accent text-paper" : ""}`}
            >
              By {v}
            </button>
          ))}
        </div>
      </div>
      {view === "chore" ? (
        <ul className="space-y-2">
          {now.map((r) => (
            <Row key={r.c.id} {...r} />
          ))}
        </ul>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.people.map((p) => {
            const mine = now.filter((r) => r.who?.id === p.id);
            const did = doneToday.filter((d) => d.personId === p.id);
            return (
              <section key={p.id} className="rounded-xl border border-line p-4">
                <h2 className="mb-2 flex items-baseline justify-between font-semibold">
                  {p.name}
                  <span className="text-sm font-normal text-muted">
                    {did.length ? `${did.length} done today` : ""}
                  </span>
                </h2>
                {mine.length ? (
                  <ul className="space-y-2">
                    {mine.map((r) => (
                      <Row key={r.c.id} {...r} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">
                    {did.length ? "All done." : "Nothing today."}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}
      {doneToday.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">
            Done today
          </h2>
          <ul className="flex flex-wrap gap-2">
            {doneToday.map((d) => (
              <li
                key={d.id}
                className="rounded-full bg-accent-soft px-3 py-1 text-sm text-accent"
              >
                {data.chores.find((c) => c.id === d.choreId)?.name}:{" "}
                {name(d.personId)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">
          Coming up
        </h2>
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {later.map(({ c, s, who }) => (
            <li
              key={c.id}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <span>
                <span className="font-medium">{c.name}</span>{" "}
                <span className="text-muted">· {who?.name ?? "anyone"}</span>
              </span>
              <span className="text-muted">
                {s.days === 1
                  ? "tomorrow"
                  : parse(s.due).toLocaleDateString(undefined, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}
              </span>
            </li>
          ))}
        </ul>
      </section>
      {undo && (
        <div className="fixed inset-x-4 bottom-20 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-ink p-4 text-paper shadow-lg sm:bottom-4">
          <span>
            {data.chores.find((c) => c.id === undo.choreId)?.name}:{" "}
            {name(undo.personId)}
          </span>
          <button
            onClick={() => {
              setData((x) => ({
                ...x,
                log: x.log.filter((d) => d.id !== undo.id),
              }));
              setUndo(null);
            }}
            className="font-semibold underline"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

function Week({ data, today }: { data: Data; today: string }) {
  const days = week(data.chores, data.people, data.log, today);
  const fair = effort(data.people, data.chores, data.log, addDays(today, -29));
  const maxMin = Math.max(1, ...fair.map((f) => f.minutes));
  return (
    <div className="space-y-6">
      <ol className="grid gap-2 sm:grid-cols-7">
        {days.map((d) => (
          <li
            key={d.date}
            className="rounded-xl border border-line bg-card p-3"
          >
            <p className="font-medium">
              {d.date === today
                ? "Today"
                : parse(d.date).toLocaleDateString(undefined, {
                    weekday: "short",
                  })}
            </p>
            <p className="mb-2 text-xs text-muted">
              {parse(d.date).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
              })}
            </p>
            <ul className="space-y-1 text-sm">
              {d.items.map((i) => (
                <li key={i.chore.id}>
                  {i.chore.name}
                  <span className="block text-xs text-muted">
                    {i.person?.name ?? "anyone"}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <section className="rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">Who's done what (last 30 days)</h2>
        <ul className="mt-3 space-y-3">
          {fair.map((f) => (
            <li key={f.person.id}>
              <div className="flex justify-between text-sm">
                <span>{f.person.name}</span>
                <span className="text-muted">
                  {f.count} chores · about{" "}
                  {f.minutes >= 60
                    ? `${Math.round(f.minutes / 6) / 10} h`
                    : `${f.minutes} min`}
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-accent-soft">
                <div
                  className="h-2 rounded-full bg-accent"
                  style={{ width: `${(f.minutes / maxMin) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Money({
  data,
  setData,
  today,
}: {
  data: Data;
  setData: SetData;
  today: string;
}) {
  const o = owed(data.people, data.log, data.payouts);
  const history = [...data.payouts].reverse().slice(0, 20);
  return (
    <div className="space-y-6">
      <ul className="grid gap-3 sm:grid-cols-3">
        {data.people.map((p) => (
          <li key={p.id} className="rounded-xl border border-line bg-card p-4">
            <p className="font-medium">{p.name}</p>
            <p className="text-3xl font-semibold">{money(o[p.id] ?? 0)}</p>
            <p className="text-sm text-muted">earned and not paid yet</p>
            {(o[p.id] ?? 0) > 0 && (
              <button
                onClick={() =>
                  confirm(`Paid ${p.name} ${money(o[p.id]!)}?`) &&
                  setData((x) => ({
                    ...x,
                    payouts: [
                      ...x.payouts,
                      {
                        id: crypto.randomUUID(),
                        personId: p.id,
                        amount: o[p.id]!,
                        date: today,
                      },
                    ],
                  }))
                }
                className={`${ghost} mt-3`}
              >
                Mark paid
              </button>
            )}
          </li>
        ))}
      </ul>
      {history.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">
            Paid out
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card text-sm">
            {history.map((p) => (
              <li key={p.id} className="flex justify-between px-4 py-3">
                <span>
                  {parse(p.date).toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "short",
                  })}
                  : {data.people.find((x) => x.id === p.personId)?.name}
                </span>
                <span className="flex gap-3">
                  {money(p.amount)}
                  <button
                    onClick={() =>
                      setData((x) => ({
                        ...x,
                        payouts: x.payouts.filter((y) => y.id !== p.id),
                      }))
                    }
                    className="text-muted hover:text-late"
                  >
                    Undo
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Setup({
  data,
  setData,
  today,
  onDone,
}: {
  data: Data;
  setData: SetData;
  today: string;
  onDone: () => void;
}) {
  const [person, setPerson] = useState("");
  const [editing, setEditing] = useState<Chore | null>(null);
  const used = (id: string) => data.log.some((d) => d.personId === id);
  return (
    <div className="space-y-6">
      {data.people.length === 0 && data.chores.length === 0 && (
        <section className="max-w-xl rounded-2xl border border-line bg-card p-6">
          <h2 className="text-xl font-semibold">Share the jobs fairly</h2>
          <p className="mt-1 text-muted">
            Add who lives here and the chores. Chores come round on their own
            schedule and rotate, so whoever has done one least goes next. Pocket
            money is optional.
          </p>
          <button
            onClick={() => {
              setData(example(today));
              onDone();
            }}
            className={`${ghost} mt-4`}
          >
            Try an example
          </button>
        </section>
      )}
      <section className="rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">People</h2>
        <ul className="mt-2 space-y-2">
          {data.people.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <input
                value={p.name}
                onChange={(e) =>
                  setData((x) => ({
                    ...x,
                    people: x.people.map((y) =>
                      y.id === p.id ? { ...y, name: e.target.value } : y,
                    ),
                  }))
                }
                className="h-10 flex-1 rounded-lg border border-line bg-paper px-3"
                aria-label="Name"
              />
              <button
                onClick={() =>
                  (used(p.id)
                    ? confirm(
                        `Remove ${p.name}? Their history stays in the stats.`,
                      )
                    : true) &&
                  setData((x) => ({
                    ...x,
                    people: x.people.filter((y) => y.id !== p.id),
                    chores: x.chores.map((c) => ({
                      ...c,
                      people: c.people.filter((id) => id !== p.id),
                    })),
                  }))
                }
                className="h-10 px-3 text-sm text-late"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!person.trim()) return;
            setData((x) => ({
              ...x,
              people: [
                ...x.people,
                { id: crypto.randomUUID(), name: person.trim() },
              ],
            }));
            setPerson("");
          }}
          className="mt-2 flex gap-2"
        >
          <input
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            placeholder="Add a person"
            className="h-10 flex-1 rounded-lg border border-line bg-paper px-3"
          />
          <button className="h-10 rounded-lg border border-line px-3 text-sm">
            Add
          </button>
        </form>
      </section>
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Chores</h2>
          <button
            onClick={() =>
              setEditing({
                id: crypto.randomUUID(),
                name: "",
                everyDays: 7,
                people: [],
                pay: 0,
                minutes: 15,
                created: today,
              })
            }
            className={ghost}
          >
            + Chore
          </button>
        </div>
        {editing && (
          <ChoreForm
            c={editing}
            people={data.people}
            isNew={!data.chores.some((c) => c.id === editing.id)}
            onSave={(c) => {
              setData((x) => ({
                ...x,
                chores: x.chores.some((y) => y.id === c.id)
                  ? x.chores.map((y) => (y.id === c.id ? c : y))
                  : [...x.chores, c],
              }));
              setEditing(null);
            }}
            onDelete={() => {
              setData((x) => ({
                ...x,
                chores: x.chores.filter((y) => y.id !== editing.id),
              }));
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
        <ul className="grid gap-2 sm:grid-cols-2">
          {data.chores.map((c) => (
            <li key={c.id}>
              <button
                onClick={() => setEditing(c)}
                className="w-full rounded-xl border border-line bg-card p-3 text-left hover:border-accent"
              >
                <span className="font-medium">{c.name}</span>
                <span className="block text-sm text-muted">
                  {everyText(c.everyDays)} ·{" "}
                  {c.people.length
                    ? c.people
                        .map((id) => data.people.find((p) => p.id === id)?.name)
                        .filter(Boolean)
                        .join(", ")
                    : "everyone"}
                  {c.pay > 0 && ` · ${money(c.pay)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm">
        <span className="text-muted">Saved in this browser.</span>
        <button
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([JSON.stringify(data)], { type: "application/json" }),
            );
            Object.assign(document.createElement("a"), {
              href: url,
              download: `chores-backup-${today}.json`,
            }).click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
          className="h-9 rounded-lg border border-line px-3"
        >
          Back up
        </button>
        <label className="flex h-9 cursor-pointer items-center rounded-lg border border-line px-3">
          Restore…
          <input
            type="file"
            accept=".json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const d = validate(JSON.parse(await f.text()));
                if (confirm("Replace everything with this backup?")) setData(d);
              } catch (err) {
                alert(
                  err instanceof SyntaxError
                    ? "That file isn't a Chores backup."
                    : (err as Error).message,
                );
              }
            }}
          />
        </label>
      </section>
    </div>
  );
}

function ChoreForm({
  c,
  people,
  isNew,
  onSave,
  onDelete,
  onCancel,
}: {
  c: Chore;
  people: Person[];
  isNew: boolean;
  onSave: (c: Chore) => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const [x, setX] = useState(c);
  const [pay, setPay] = useState(c.pay ? (c.pay / 100).toFixed(2) : "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!x.name.trim()) return;
        onSave({
          ...x,
          name: x.name.trim(),
          pay: Math.round(Number(pay.replace(/[^\d.]/g, "")) * 100) || 0,
        });
      }}
      className="space-y-4 rounded-2xl border border-accent bg-card p-5"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium sm:col-span-3">
          Chore
          <input
            autoFocus={isNew}
            value={x.name}
            onChange={(e) => setX({ ...x, name: e.target.value })}
            placeholder="Take the bins out"
            className={field}
          />
        </label>
        <label className="text-sm font-medium">
          How often
          <select
            value={x.everyDays}
            onChange={(e) => setX({ ...x, everyDays: Number(e.target.value) })}
            className={field}
          >
            {EVERY.map(([d, l]) => (
              <option key={d} value={d}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Takes about (minutes)
          <input
            value={x.minutes}
            onChange={(e) =>
              setX({
                ...x,
                minutes: Number(e.target.value.replace(/\D/g, "")) || 0,
              })
            }
            inputMode="numeric"
            className={field}
          />
        </label>
        <label className="text-sm font-medium">
          Pocket money (optional)
          <input
            value={pay}
            onChange={(e) => setPay(e.target.value)}
            inputMode="decimal"
            placeholder="$0.00"
            className={field}
          />
        </label>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">
          Shared between (none picked = everyone)
        </legend>
        <div className="flex flex-wrap gap-2">
          {people.map((p) => {
            const on = x.people.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setX({
                    ...x,
                    people: on
                      ? x.people.filter((id) => id !== p.id)
                      : [...x.people, p.id],
                  })
                }
                className={`h-10 rounded-full px-4 text-sm ${on ? "bg-accent text-paper" : "border border-line"}`}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button className={primary}>Save</button>
        <button
          type="button"
          onClick={onCancel}
          className={`${btn} text-muted`}
        >
          Cancel
        </button>
        {!isNew && (
          <button
            type="button"
            onClick={() => confirm(`Delete ${c.name}?`) && onDelete()}
            className={`${btn} ml-auto text-late hover:bg-late-soft`}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

function example(today: string): Data {
  const people = ["Mum", "Dad", "Aroha", "Tama"].map((name) => ({
    id: crypto.randomUUID(),
    name,
  }));
  const [mum, dad, aroha, tama] = people.map((p) => p.id) as [
    string,
    string,
    string,
    string,
  ];
  const start = addDays(today, -21);
  const c = (
    name: string,
    everyDays: number,
    who: string[],
    pay: number,
    minutes: number,
  ): Chore => ({
    id: crypto.randomUUID(),
    name,
    everyDays,
    people: who,
    pay,
    minutes,
    created: start,
  });
  const chores = [
    c("Dishes", 1, [aroha, tama, mum, dad], 100, 20),
    c("Feed the cat", 1, [aroha, tama], 50, 2),
    c("Bins out", 7, [aroha, tama], 200, 5),
    c("Vacuum lounge", 7, [], 300, 25),
    c("Clean bathroom", 7, [mum, dad, aroha], 500, 40),
    c("Mow lawns", 14, [dad, tama], 1000, 60),
    c("Wash the car", 30, [], 800, 45),
  ];
  // three weeks of history following the rotation, with the odd day missed
  const log: Done[] = [];
  for (let i = 0; i < 21; i++) {
    const d = addDays(start, i);
    for (const ch of chores) {
      const due = status(ch, log, d);
      if (due.days > 0 || (i % 9 === 4 && ch.everyDays === 1)) continue;
      const who = whoseTurn(ch, people, log)!;
      log.push({
        id: crypto.randomUUID(),
        choreId: ch.id,
        personId: who.id,
        date: d,
        pay: ch.pay,
      });
    }
  }
  return {
    version: 1,
    people,
    chores,
    log,
    payouts: [
      {
        id: crypto.randomUUID(),
        personId: aroha,
        amount: 1500,
        date: addDays(today, -7),
      },
    ],
  };
}
