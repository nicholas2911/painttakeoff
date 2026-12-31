/** Bridge exposed by electron/preload.cjs (absent in the plain web build). */
import type { UpdateState } from './types';

export interface PaintTakeoffBridge {
  onOpenPdfPath(cb: (path: string) => void): void;
  readPdf(path: string): Promise<Uint8Array>;
  windowControls: {
    minimize(): void;
    toggleMaximize(): void;
    close(): void;
    isMaximized(): Promise<boolean>;
    onMaximizeChange(cb: (maximized: boolean) => void): void;
  };
  sideWindow?: {
    act(what: 'minimize' | 'full' | 'next' | 'main', name: string): void;
    onState(cb: ((state: { full: boolean; monitors: number }) => void) | null, name: string): void;
  };
  updates?: {
    onState(cb: (state: UpdateState) => void): void;
    download(): void;
    restart(): void;
    checkNow(): Promise<{ ok: boolean; latest?: boolean; busy?: boolean }>;
  };
  /** Open Discord's "connect" page in the browser. */
  openDiscord?(url: string): void;
  /** Write the saves out to disk now. */
  flushSaves?(): void;
  /** Null: the user cancelled. */
  printPdf?(fileName: string): Promise<string | null>;
}

declare global {
  interface Window {
    painttakeoff?: PaintTakeoffBridge;
  }
}

export {};
