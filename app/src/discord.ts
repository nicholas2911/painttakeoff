/**
 * Linking someone's Discord to their sign-in, so a report opens a private
 * ticket with them in it. Optional: reports work the same without it.
 * The linking itself happens in their browser, on Discord's own page.
 */
import { callServer, currentPass } from './auth/session';

export interface DiscordState {
  /** Our server is set up for it. */
  ready: boolean;
  /** Their name there, or '' when not linked. */
  name: string;
}

/** What the server last said, so moving between screens doesn't flicker. */
let known: { user: string; state: DiscordState } | null = null;
export function knownDiscord(): DiscordState | null {
  return known && known.user === currentPass()?.userId ? known.state : null;
}

/** Null when the server can't be asked (no internet, or not set up yet). */
export async function askDiscord(): Promise<DiscordState | null> {
  const user = currentPass()?.userId;
  if (!user) return null;
  try {
    const r = await callServer('my_discord', {});
    if (typeof r.ready !== 'boolean') return null;
    known = { user, state: { ready: r.ready, name: typeof r.name === 'string' ? r.name : '' } };
    return knownDiscord();
  } catch {
    return null;
  }
}

/** Open Discord's page in the browser. False if that couldn't be started. */
export async function linkDiscord(): Promise<boolean> {
  try {
    const { url } = await callServer('start_discord', {});
    if (typeof url !== 'string' || !url.startsWith('https://discord.com/oauth2/authorize?')) return false;
    if (window.painttakeoff?.openDiscord) window.painttakeoff.openDiscord(url);
    else window.open(url, '_blank', 'noopener');
    return true;
  } catch {
    return false;
  }
}

export async function unlinkDiscord(): Promise<boolean> {
  try {
    await callServer('stop_discord', {});
    if (known) known = { ...known, state: { ...known.state, name: '' } };
    return true;
  } catch {
    return false;
  }
}
