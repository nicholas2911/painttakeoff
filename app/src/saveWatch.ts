/**
 * Watches the app's own saves (localStorage keys under pt:v1:) so the
 * status bar can say "Saved" — or say plainly when a save failed (storage
 * full), which the stores otherwise swallow to keep working in memory.
 */
export interface SaveState {
  /** Last successful save (ms), or 0 before any. */
  at: number;
  /** Last failure (ms) after the last success, or 0. */
  failedAt: number;
}

let state: SaveState = { at: 0, failedAt: 0 };
const listeners = new Set<(s: SaveState) => void>();

function emit(next: SaveState) {
  state = next;
  for (const l of listeners) l(state);
}

export function saveState(): SaveState {
  return state;
}

export function onSaveState(cb: (s: SaveState) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Chromium keeps saves in memory for a while (up to a minute when there are
 *  many): have the desktop app write them out shortly after each. */
let flush = 0;
function toDisk() {
  if (!window.painttakeoff?.flushSaves || flush) return;
  flush = window.setTimeout(() => {
    flush = 0;
    window.painttakeoff?.flushSaves?.();
  }, 1000);
}

let installed = false;
const failed = new Set<string>();
export function installSaveWatch(): void {
  if (installed || typeof Storage === 'undefined') return;
  installed = true;
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
    if (this !== window.localStorage || !String(key).startsWith('pt:v1:')) return orig.call(this, key, value);
    try {
      orig.call(this, key, value);
    } catch (e) {
      failed.add(key);
      emit({ ...state, failedAt: Date.now() });
      throw e;
    }
    // Still failing until every row that failed has saved since (a small
    // row fitting doesn't mean the big one did).
    failed.delete(key);
    toDisk();
    emit({ at: Date.now(), failedAt: failed.size ? state.failedAt : 0 });
  };
  // A row that's taken away (a copy that didn't fit) isn't waiting any more.
  const drop = Storage.prototype.removeItem;
  Storage.prototype.removeItem = function (this: Storage, key: string) {
    drop.call(this, key);
    if (this === window.localStorage && failed.delete(key) && !failed.size) emit({ ...state, failedAt: 0 });
  };
}
