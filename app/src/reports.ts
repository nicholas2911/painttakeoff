/**
 * Problems and ideas people send from inside the app. A report is kept on
 * this computer until the server says it has it, so one written without
 * internet goes out later. Each has its own key, so sending twice files once.
 *
 * Only what the form shows is sent: never the plan, its name or any prices.
 * Nothing here may load the tools: the crash screen uses it too.
 */
import pkg from '../package.json';
import { AuthError, callServer, currentPass } from './auth/session';

export const REPORT_KINDS = [
  { id: 'broken', label: 'Something’s broken' },
  { id: 'numbers', label: 'Numbers look wrong' },
  { id: 'idea', label: 'I have an idea' },
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number]['id'];

export interface Report {
  kind: ReportKind;
  message: string;
  trade: string;
  /** What was on screen. */
  place: string;
  /** The error, when the app stopped. */
  detail: string;
}

interface Waiting extends Report {
  key: string;
  /** Who wrote it: someone else signing in here must not send it as theirs. */
  by: string;
  version: string;
}

export const MAX_MESSAGE = 3000;
/** Not under `pt:v1:`, so a project backup never carries one. */
const KEY = 'pt:reports';

function load(): Waiting[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.key === 'string' && typeof x.message === 'string' && typeof x.by === 'string') : [];
  } catch {
    return [];
  }
}

let waiting = load();

function save() {
  try {
    if (waiting.length) localStorage.setItem(KEY, JSON.stringify(waiting));
    else localStorage.removeItem(KEY);
    window.painttakeoff?.flushSaves?.();
  } catch {
    /* storage full: still sent if there's internet now */
  }
}

/** The numbers reports got on the server, by key. */
const sent = new Map<string, number>();
let last: AuthError | null = null;

async function sendWaiting(): Promise<void> {
  const me = currentPass()?.userId;
  last = null;
  for (const w of waiting.filter((x) => x.by === me)) {
    const { by: _by, ...report } = w;
    try {
      const r = await callServer('send_report', { report });
      // Anything else isn't our server's answer: keep the report.
      if (typeof r.id !== 'number') continue;
      sent.set(w.key, r.id);
      waiting = waiting.filter((x) => x.key !== w.key);
      save();
    } catch (e) {
      if (e instanceof AuthError) last = e;
      // No internet or not signed in: the rest won't go either.
      if (!(e instanceof AuthError) || e.server || e.status === 401) return;
    }
  }
}

let queue: Promise<void> = Promise.resolve();
/** Send what's waiting, one run at a time. Never throws. */
export function flushReports(): Promise<void> {
  if (!waiting.length) return queue;
  queue = queue.then(sendWaiting).catch(() => {});
  return queue;
}

export type SendResult = { id: number } | { waiting: 'offline' | 'signin' | 'later' };

export async function sendReport(r: Report): Promise<SendResult> {
  const key = crypto.randomUUID();
  waiting = [...waiting, { ...r, message: r.message.trim().slice(0, MAX_MESSAGE), detail: r.detail.slice(0, 500), key, by: currentPass()?.userId ?? '', version: pkg.version }];
  save();
  await flushReports();
  const id = sent.get(key);
  if (id !== undefined) return { id };
  const e = last as AuthError | null;
  if (e?.status === 401) return { waiting: 'signin' };
  return { waiting: e && e.status === 0 ? 'offline' : 'later' };
}
