/**
 * The user's own prices, on screen: the boxes that stay empty until they
 * type a number (ours shows only as an example), the window that asks for
 * what a job still needs, and the hooks each trade keeps its book and job
 * with. The rules are in mine.ts.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import NumberBox from '../../components/NumberBox';
import { useEscape } from '../../useEscape';
import {
  bookAsks, forgetItem, freshExamples, isItemPath, itemAsks, itemAt, loadMine, openItems, rememberItem, saveMine, saveMineItems, stillNeeded, withItemAt,
  boughtName, fieldAt, isBought, mineItemsOf, usualItems,
  type Ask, type ItemKit,
} from './mine';
import { usePaper } from '../../invoice/paper';
import { filled, heldPrices, saveHeld } from './held';
import type { BidInfo } from '../../bids';
import { loadProjects } from '../../pdf/projectStore';
import type { Buy } from '../../suppliers';
import { rateAt, withRate, type RateGroup } from './rates';

// ---------- a number box that starts empty ----------

interface PriceCtx {
  /** Whether a path is a price (else a plain fact, filled in for them). */
  yours(path: string): boolean;
  has(path: string): boolean;
  add(path: string): void;
  drop(path: string): void;
  held: boolean;
}
const Ctx = createContext<PriceCtx | null>(null);

const two = (v: number) => String(Math.round(v * 100) / 100);
const EXAMPLE = 'Only an example. It doesn’t count until you type your own.';

/** A NumberBox for one of the user's prices. Until it's theirs it is empty,
 *  with our number faded behind it. */
export function PriceBox(props: ComponentProps<typeof NumberBox> & { path?: string; use?: boolean }) {
  const { path, use, ...box } = props;
  const ctx = useContext(Ctx);
  const empty = !!ctx && !!path && ctx.yours(path) && !ctx.has(path);
  const ours = (box.format ?? two)(box.value);
  return (
    <>
      <NumberBox
        {...box}
        value={empty ? NaN : box.value}
        placeholder={empty ? (box.value > 0 ? `e.g. ${ours}` : 'type it') : box.placeholder}
        title={empty ? EXAMPLE : box.title}
        className={`${box.className ?? ''}${empty ? ' price-empty' : ''}`.trim() || undefined}
        onChange={(v) => {
          if (!ctx || !path) return box.onChange(v);
          // Emptied again before it was ever filled in: back to no price.
          if (Number.isNaN(v)) return ctx.drop(path);
          box.onChange(v);
          if (ctx.yours(path)) ctx.add(path);
        }}
      />
      {empty && use && box.value > 0 && (
        <button type="button" className="price-use" title="Use our example as your price" onClick={() => ctx.add(path)}>
          Use {ours}
        </button>
      )}
    </>
  );
}

/** Said at the top of a rates window while any of its boxes is empty. */
export function PriceNote(props: { paths: readonly string[]; children?: ReactNode }) {
  const ctx = useContext(Ctx);
  if (!ctx || !props.paths.some((p) => ctx.yours(p) && !ctx.has(p))) return null;
  return (
    <div className="pb-starter">
      <strong>Type your own numbers.</strong> The grey ones are only examples and don’t count. You don’t need them all:
      your quote asks for the ones a job uses. {props.children}
    </div>
  );
}

/** Beside a rates window's title, unless it's a sent bid's own prices. */
export function EveryJob() {
  return useContext(Ctx)?.held ? null : <span className="pb-sub">saved on this computer, for every job</span>;
}

/** Under a rates window's title: whose prices these are, and the way to a
 *  supplier's file. */
export function BookNotes(props: { suppliers?: boolean }) {
  const held = useContext(Ctx)?.held;
  const { openSuppliers } = usePaper();
  return (
    <>
      {held && (
        <p className="we-note we-warn">
          This bid has gone out, so it keeps the prices it was made with. Changes here are for this bid only.
        </p>
      )}
      {props.suppliers !== false && !held && (
        <button type="button" className="unit-switch supplier-open" onClick={openSuppliers}>
          Update from a supplier’s price file…
        </button>
      )}
    </>
  );
}

// ---------- a trade's price book and its job, with what's the user's ----------

export interface BookState<B extends object> {
  book: B;
  setBook(b: B): void;
  mine: ReadonlySet<string>;
  set(path: string, v: number): void;
  add(path: string): void;
  drop(path: string): void;
  /** Every rate back to empty. */
  clear(): void;
  /** The open bid has gone out: these are the prices it went with, and
   *  changing them changes only that bid. */
  held: boolean;
  /** The user's usual prices, whatever the open bid holds. */
  usual(): { book: B; mine: ReadonlySet<string> };
  setUsual(changes: readonly PriceChange[]): void;
}

export interface PriceChange {
  path: string;
  v: number;
}

export function useBook<B extends object>(o: {
  tool: string;
  key: string;
  load(): B;
  save(b: B): void;
  defaults: B;
  groups: readonly RateGroup[];
  standard?: readonly string[];
  /** The open project: a bid that has gone out has prices of its own. */
  project: { id: string; bid?: BidInfo } | null;
}): BookState<B> {
  const projectId = o.project?.id ?? null;
  const usual = () => {
    const book = o.load();
    const paths = bookAsks(o.groups, o.standard).map((a) => a.path);
    const mine = loadMine(o.tool, o.key, book, o.defaults, paths);
    return { book: freshExamples(book, mine, o.defaults, paths), mine };
  };
  const open = (): { book: B; mine: Set<string>; held: string | null } => {
    const h = projectId ? heldPrices(o.tool, projectId) : null;
    return h ? { book: filled(o.defaults, h.book), mine: new Set(h.mine), held: projectId } : { ...usual(), held: null };
  };
  const [state, setState] = useState(open);
  // Two changes in one click (the number, then that it's theirs) must both
  // land, so the latest is kept here too.
  const now = useRef(state);
  // A bid that has gone out opens with the prices it went with.
  const bid = o.project?.bid;
  const seen = useRef({ projectId, bid });
  useEffect(() => {
    if (seen.current.projectId === projectId && seen.current.bid === bid) return;
    seen.current = { projectId, bid };
    now.current = open();
    setState(now.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, bid]);
  const put = (change: { book?: B; mine?: Set<string> }) => {
    const next = { ...now.current, ...change };
    now.current = next;
    setState(next);
    if (next.held) return saveHeld(o.tool, next.held, { book: next.book, mine: [...next.mine] });
    o.save(next.book);
    saveMine(o.tool, next.mine);
  };
  const add = (path: string) => put({ mine: new Set(now.current.mine).add(path) });
  return {
    ...state,
    held: state.held !== null,
    usual,
    setUsual: (changes) => {
      const from = now.current.held ? usual() : now.current;
      const book = changes.reduce((b, c) => withRate(b, c.path, c.v), from.book);
      const mine = new Set([...from.mine, ...changes.map((c) => c.path)]);
      if (!now.current.held) return put({ book, mine });
      o.save(book);
      saveMine(o.tool, mine);
    },
    setBook: (book) => put({ book }),
    set: (path, v) => {
      put({ book: withRate(now.current.book, path, v) });
      add(path);
    },
    add,
    drop: (path) => {
      const mine = new Set(now.current.mine);
      mine.delete(path);
      put({ book: withRate(now.current.book, path, rateAt(o.defaults, path)), mine });
    },
    clear: () => put({ book: structuredClone(o.defaults), mine: new Set() }),
  };
}

export interface ItemState<J extends object> {
  job: J;
  setJob(j: J): void;
  kit: ItemKit<J>;
  mine: ReadonlySet<string>;
  set(path: string, v: number): void;
  add(path: string): void;
  drop(path: string): void;
  /** Where each project's row is saved (before its id). */
  prefix?: string;
}

/** The open project's job for a trade: what's saved, or its starting lists
 *  with the user's usual prices in them. */
export function useJobItems<J extends object>(o: {
  kit: ItemKit<J>;
  /** The open project (its row is read again when it changes). */
  project: { id: string } | null;
  /** The key its row is saved under, before the project's id. */
  prefix: string;
  load(projectId: string): J;
  save(projectId: string, j: J): void;
}): ItemState<J> {
  const { kit, project } = o;
  const open = () => {
    if (!project) return openItems(kit, null, kit.starter(), false);
    let saved = false;
    try {
      saved = localStorage.getItem(o.prefix + project.id) !== null;
    } catch {
      /* as if new */
    }
    return openItems(kit, project.id, o.load(project.id), saved);
  };
  const [state, setState] = useState(open);
  const now = useRef(state);
  const seen = useRef(project);
  useEffect(() => {
    if (seen.current === project) return;
    seen.current = project;
    now.current = open();
    setState(now.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);
  const put = (next: { job: J; mine: Set<string> }) => {
    now.current = next;
    setState(next);
    if (!project) return;
    o.save(project.id, next.job);
    saveMineItems(kit.tool, project.id, next.mine);
  };
  const add = (path: string) => {
    put({ ...now.current, mine: new Set(now.current.mine).add(path) });
    const v = itemAt(now.current.job, path);
    if (v !== undefined) rememberItem(kit, path, v);
  };
  return {
    ...state,
    kit,
    prefix: o.prefix,
    setJob: (job) => put({ ...now.current, job }),
    set: (path, v) => {
      put({ ...now.current, job: withItemAt(now.current.job, path, v) });
      add(path);
    },
    add,
    drop: (path) => {
      const [list, , field] = path.split('/');
      const blank = kit.specs.find((s) => s.list === list)?.blank() as Record<string, number> | undefined;
      const mine = new Set(now.current.mine);
      mine.delete(path);
      put({ job: withItemAt(now.current.job, path, itemAt(kit.starter(), path) ?? blank?.[field] ?? 0), mine });
      forgetItem(kit.tool, path);
    },
  };
}

// ---------- what a job still needs ----------

export interface Prices {
  /** Prices this job uses that aren't the user's yet. */
  needs: readonly Ask[];
  /** A price, or null while something is missing. */
  only(price: number): number | null;
  /** Whether something worked out from the rates uses only the user's own. */
  known(run: (book: never) => unknown): boolean;
  /** Hourly rate and markup still empty: what the first-time window asks. */
  basicsMissing: boolean;
  /** The first-time window. */
  basics(onClose: () => void): ReactNode;
  /** The trade's windows: its boxes know which prices are the user's. */
  provide(children: ReactNode): ReactNode;
  /** The questions while something is missing, then the document itself. */
  gate(open: boolean, onClose: () => void, main: () => ReactNode, extra?: ReactNode): ReactNode;
  /** The questions on their own (the bid sheet has a button for them). */
  questions(onDone: () => void, onClose: () => void, extra?: ReactNode): ReactNode;
  /** The materials it prices, with the user's usual price for each. */
  buys(): Omit<Buy, 'tool' | 'toolName'>[];
  /** New usual prices (a supplier's file): for every job that hasn't gone
   *  out, but not where a job was given a different price of its own. */
  takePrices(changes: readonly PriceChange[]): void;
}

export function usePrices<B extends object, J extends object>(o: {
  /** "Electrical" */
  name: string;
  /** What opens when it's all there: "Estimate". */
  mainLabel: string;
  groups: readonly RateGroup[];
  standard?: readonly string[];
  basics: readonly string[];
  book: BookState<B>;
  items?: ItemState<J>;
  /** Paths this one job settles itself (a quote's own markup). */
  settled?(path: string): boolean;
  /** Everything the document shows, from a book; `swap` puts a tried price
   *  into the job and its takeoff. */
  run(book: B, swap: <T>(x: T) => T): unknown;
  /** What `run` reads besides the book. */
  deps: readonly unknown[];
  /** Its takeoff, to skip the things this job doesn't use. */
  takeoff?: unknown;
  /** What's measured, in words. */
  measured: readonly string[];
}): Prices {
  const { book, items } = o;
  const [asking, setAsking] = useState(false);
  const rateAsks = useMemo(() => bookAsks(o.groups, o.standard), [o.groups, o.standard]);
  const paths = useMemo(() => new Set(rateAsks.map((a) => a.path)), [rateAsks]);
  const settled = o.settled;
  const has = (path: string) => (isItemPath(path) ? !!items?.mine.has(path) : book.mine.has(path) || !!settled?.(path));
  const needs = useMemo(() => {
    const text = items && o.takeoff ? JSON.stringify(o.takeoff) : null;
    return stillNeeded({
      asks: [...rateAsks, ...(items ? itemAsks(items.job, items.kit.specs) : [])],
      has,
      book: book.book,
      job: items?.job,
      uses: text === null ? undefined : (id) => text.includes(JSON.stringify(id)),
      run: o.run,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `has` and `run` read what's listed
  }, [rateAsks, book.book, book.mine, items?.job, items?.mine, ...o.deps]);

  const ctx: PriceCtx = {
    yours: (path) => isItemPath(path) || paths.has(path),
    has,
    add: (path) => (isItemPath(path) ? items?.add(path) : book.add(path)),
    drop: (path) => (isItemPath(path) ? items?.drop(path) : book.drop(path)),
    held: book.held,
  };
  const provide = (children: ReactNode) => <Ctx.Provider value={ctx}>{children}</Ctx.Provider>;
  const field = (a: Ask) => ({
    value: isItemPath(a.path) ? (itemAt(items?.job ?? {}, a.path) ?? 0) : rateAt(book.book, a.path),
    set: (v: number) => (isItemPath(a.path) ? items?.set(a.path, v) : book.set(a.path, v)),
  });
  const basicAsks = o.basics.map((p) => rateAsks.find((a) => a.path === p)!);

  const questions: Prices['questions'] = (onDone, onClose, extra) =>
    provide(
      <PriceQuestions
        title={`Your ${o.name} prices`}
        needs={needs}
        has={has}
        field={field}
        measured={o.measured}
        doneLabel={`See your ${o.mainLabel.toLowerCase()}`}
        extra={extra}
        onDone={onDone}
        onClose={onClose}
      />,
    );

  const buys: Prices['buys'] = () => {
    const { book: usualBook, mine } = book.usual();
    const kit = items?.prefix ? items.kit : null;
    const usualOf = kit ? usualItems(kit.tool) : {};
    return [
      ...rateAsks.filter(isBought).map((a) => ({ path: a.path, group: a.group.replace(/\s*\(.*\)/, ''), ...boughtName(a), price: mine.has(a.path) ? rateAt(usualBook, a.path) : null })),
      ...(kit ? itemAsks(kit.starter(), kit.specs) : [])
        // Loose wires are bought for pipe, not for cable.
        .filter((a) => isBought(a) && !(a.path.endsWith('/wirePrice') && fieldAt(kit!.starter(), a.path, 'kind') === 'cable'))
        .map((a) => ({ path: a.path, group: a.group.replace(/ on this job$/, ''), ...boughtName(a), price: usualOf[a.path] ?? null })),
    ];
  };
  const takePrices: Prices['takePrices'] = (changes) => {
    const rates = changes.filter((c) => !isItemPath(c.path));
    if (rates.length) book.setUsual(rates);
    if (!items?.prefix) return;
    const { kit, prefix } = items;
    const was = usualItems(kit.tool);
    const list = changes.filter((c) => isItemPath(c.path));
    for (const c of list) {
      rememberItem(kit, c.path, c.v);
      const here = itemAt(items.job, c.path);
      if (here !== undefined && !book.held && (!items.mine.has(c.path) || here === was[c.path])) items.set(c.path, c.v);
    }
    if (list.length) repriceJobs(kit.tool, prefix, list.filter((c) => was[c.path] !== undefined), was);
  };

  const open = useRef(false);
  return {
    needs,
    buys,
    takePrices,
    only: (price) => (needs.length ? null : price),
    known: (run) =>
      stillNeeded({ asks: rateAsks, has, book: book.book, run: (b) => run(b as never) }).length === 0,
    basicsMissing: basicAsks.some((a) => !has(a.path)),
    basics: (onClose) => provide(<PriceBasics name={o.name} asks={basicAsks} has={has} field={field} onClose={onClose} />),
    provide,
    questions,
    gate: (isOpen, onClose, main, extra) => {
      // Once asked, the window stays until they say they're done.
      if (isOpen && needs.length && !asking) setAsking(true);
      if (!isOpen && open.current && asking) setAsking(false);
      open.current = isOpen;
      if (!isOpen) return null;
      return needs.length || asking ? questions(() => setAsking(false), onClose, extra) : main();
    },
  };
}

/** Other jobs still being worked on that have the old usual price. */
function repriceJobs(tool: string, prefix: string, changes: readonly PriceChange[], was: Record<string, number>): void {
  for (const p of loadProjects()) {
    if (heldPrices(tool, p.id)) continue;
    try {
      const raw = localStorage.getItem(prefix + p.id);
      if (!raw) continue;
      const mine = new Set(mineItemsOf(tool, p.id));
      const job = JSON.parse(raw) as object;
      const next = changes.reduce((j, c) => (mine.has(c.path) && itemAt(j, c.path) === was[c.path] ? withItemAt(j, c.path, c.v) : j), job);
      if (next !== job) localStorage.setItem(prefix + p.id, JSON.stringify(next));
    } catch {
      /* a damaged row stays as it is */
    }
  }
}

/** "hourly rate, markup and 4 more" */
export function needWords(needs: readonly Ask[], most = 3): string {
  const words = needs.slice(0, most).map((a) => {
    const what = a.label.replace(/\s*\([^)]*\)/g, '').split(', ')[0].replace(/\s*×$/, '').trim();
    const text = a.row ? `${a.row} ${what}` : what;
    return a.row ? text : text.charAt(0).toLowerCase() + text.slice(1);
  });
  const more = needs.length - words.length;
  if (more > 0) return `${words.join(', ')} and ${more} more`;
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? '');
}

interface FieldsProps {
  has(path: string): boolean;
  field(a: Ask): { value: number; set(v: number): void };
}

/** One number to fill in. */
function AskField(props: FieldsProps & { ask: Ask; onEnter(): void }) {
  const { ask: a } = props;
  const { value, set } = props.field(a);
  const k = a.kind === 'pct' ? 100 : 1;
  const done = props.has(a.path);
  return (
    <div className={`price-ask${done ? ' done' : ''}`}>
      <label>
        <span>{a.label}</span>
        <PriceBox
          path={a.path}
          value={value * k}
          format={two}
          accept={(x) => (a.kind === 'by' ? x > 0 : a.kind === 'pct' ? x <= 1000 : true)}
          onChange={(v) => set(v / k)}
          onEnter={props.onEnter}
        />
      </label>
      {done ? (
        <span className="price-tick" title="Saved">✓</span>
      ) : value > 0 ? (
        <button type="button" className="price-use" title="Use our example as your price" onClick={() => set(value)}>
          Use {two(value * k)}
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

/** Ready to type in the first box. A moment later, so the Q that opened the
 *  window isn't typed into it. */
function useFirstBox(root: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const t = setTimeout(() => root.current?.querySelector<HTMLInputElement>('.price-ask input')?.focus(), 0);
    return () => clearTimeout(t);
  }, [root]);
}

/** Enter goes to the next empty box. */
function nextBox(root: HTMLElement | null): void {
  const boxes = [...(root?.querySelectorAll<HTMLInputElement>('.price-ask input') ?? [])];
  const at = boxes.indexOf(document.activeElement as HTMLInputElement);
  const next = [...boxes.slice(at + 1), ...boxes.slice(0, Math.max(0, at))].find((b) => b.value.trim() === '');
  if (next) next.focus();
  else (document.activeElement as HTMLElement | null)?.blur();
}

/** Asks for the prices one job uses, and nothing else. */
function PriceQuestions(props: FieldsProps & {
  title: string;
  needs: readonly Ask[];
  measured: readonly string[];
  doneLabel: string;
  extra?: ReactNode;
  onDone(): void;
  onClose(): void;
}) {
  useEscape(props.onClose);
  // An answered one stays put with its tick; one that turns out to matter
  // later joins its group.
  const [rows, setRows] = useState<readonly Ask[]>(props.needs);
  const fresh = props.needs.filter((n) => !rows.some((r) => r.path === n.path));
  if (fresh.length) setRows([...rows, ...fresh]);
  const root = useRef<HTMLDivElement>(null);
  useFirstBox(root);
  const groups = [...new Set(rows.map((r) => r.group))];
  const left = props.needs.length;
  const enter = () => nextBox(root.current);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal price-questions" role="dialog" aria-label={props.title} ref={root}>
        <div className="modal-title">
          {props.title} <EveryJob />
        </div>
        <div className="price-lead">
          {props.measured.length > 0 && (
            <>
              You measured <strong>{props.measured.join(', ')}</strong>.{' '}
            </>
          )}
          Fill in what this job uses and you’ll see your price. The grey numbers are only examples: they don’t count
          until you type your own, or click Use.
        </div>
        <div className="price-groups">
          {groups.map((g) => {
            const own = rows.filter((r) => r.group === g);
            const lines = [...new Set(own.map((r) => r.row ?? r.path))];
            return (
              <div className="price-group" key={g}>
                <div className="pb-group-title">{g}</div>
                {lines.map((line) => {
                  const asks = own.filter((r) => (r.row ?? r.path) === line);
                  return (
                    <div className={asks[0].row ? 'price-item' : 'price-line'} key={line}>
                      {asks[0].row && <div className="price-item-name">{asks[0].row}</div>}
                      {asks.map((a) => (
                        <AskField key={a.path} ask={a} has={props.has} field={props.field} onEnter={enter} />
                      ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="modal-actions">
          <span className="price-left" role="status">
            {left ? `${left} still needed` : 'All set'}
          </span>
          {props.extra}
          <button className="tool" onClick={props.onClose}>
            Later
          </button>
          <button className="tool go-button" disabled={left > 0} onClick={props.onDone}>
            {props.doneLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The first time a trade is picked: the numbers every job needs. */
function PriceBasics(props: FieldsProps & { name: string; asks: readonly Ask[]; onClose(): void }) {
  useEscape(props.onClose);
  const root = useRef<HTMLDivElement>(null);
  useFirstBox(root);
  const ready = props.asks.every((a) => props.has(a.path));
  return (
    <div className="modal-backdrop">
      <div className="modal price-questions price-basics" role="dialog" aria-label={`Before you price ${props.name}`} ref={root}>
        <div className="modal-title">Before you price {props.name}</div>
        <div className="price-lead">
          Every {props.name} job uses these. You only do this once, and you can change them any time with the{' '}
          <strong>$</strong> button.
        </div>
        <div className="price-groups">
          <div className="price-group">
            {props.asks.map((a) => (
              <div className="price-line" key={a.path}>
                <AskField ask={a} has={props.has} field={props.field} onEnter={() => nextBox(root.current)} />
              </div>
            ))}
          </div>
        </div>
        <p className="price-foot">The grey numbers are only examples. They don’t count until you type your own, or click Use.</p>
        <div className="modal-actions">
          {ready ? (
            <button className="tool go-button" onClick={props.onClose}>
              Save
            </button>
          ) : (
            <button className="tool" onClick={props.onClose}>
              Skip for now
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
