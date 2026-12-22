import type { TextLine } from './scaleNotes';

/**
 * The room's name printed on the plan ("HOBBY ROOM", "Office 2.04",
 * "MASTER BEDROOM"), read from the text inside a Quick Area fill so the room
 * can be named for you. Areas, dimensions, notes and tags are skipped.
 */

const AREA = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:S\.?\s?F\.?|SQ\.?\s*FT\.?|SQ\.?\s*F\.?|SQUARE\s+FEET|FT²|FT2|m²|m2|sq\.?\s*m|sqm)(?![A-Za-z0-9])/gi;
/** Feet-inches, metric dims, ratios: 12'-6", 3600, 1:50, 2400 x 1200. */
const DIMENSION = /\d+\s*['′]|\d+\s*["″]|\b\d+\s*[x×]\s*\d+\b|\b1\s*:\s*\d+\b|^\s*[\d.,\s\-/]+\s*(mm|m|cm)?\s*$/i;
/** Words that are notes, not names. */
const NOTE =
  /\b(SEE|TYP|TYPICAL|SIM|SIMILAR|EQ|U\.?N\.?O|NTS|SCALE|DETAIL|SECTION|ELEVATION|PLAN|NOTE|NOTES|EXISTING|EXIST|NEW|DEMO|REMOVE|PROVIDE|INSTALL|ABOVE|BELOW|CLG|CEILING HEIGHT|AFF|A\.F\.F|DN|UP|WALL|PARTITION|GRID|DOOR|WINDOW|MATCH|ALIGN|FINISH|CONT|VERIFY|REF|DWG|SHEET|TOTAL|GROSS|AREA)\b/i;

/** Words of a sentence or a note ("existing kitchen to be replaced"). */
const STOP = /\b(to|be|the|for|all|with|are|is|see|at|by|per|as|from|on|or|existing|exist|new|typ|remain|replaced|removed|above|below|details?|drawings?|schedules?|engineer(ing)?|sections?|isometric|interior|elevations?|specified|elsewhere|project|construction|name|scope|plans?|lighting|power|systems?|criteria|renovations?)\b/i;
/** A room name has one of these in it. Anything else (furniture labels,
 *  finish tags, notes) is left alone: a wrong name is worse than "Room 3". */
const ROOM_WORD =
  /\b(ROOMS?|OFFICES?|BED(ROOM)?S?|BATH(ROOM)?S?|ENSUITE|POWDER|WASHROOMS?|W\.?R\.?|W\.?C\.?|TOILETS?|KITCHEN(ETTE)?|LIVING|DINING|FAMILY|GREAT|DEN|STUDY|LIBRARY|HALL(WAY)?|CORRIDOR|ENTRY|ENTRANCE|FOYER|VESTIBULE|LOBBY|RECEPTION|WAITING|LOUNGE|CLOSET|W\.?I\.?C\.?|STORAGE|STOR\.?|PANTRY|LAUNDRY|MUD|UTILITY|MECH(ANICAL)?|ELEC(TRICAL)?|SERVER|JANITOR|JAN\.?|CUSTODIAN|GARAGE|NURSERY|MASTER|PRIMARY|GUEST|SUITE|STAIRS?|STAIRWELL|ELEV(ATOR)?|CLASS(ROOM)?|LAB|GYM|MEETING|CONFERENCE|BOARDROOM|BREAK|STAFF|WORK(ROOM|SHOP)?|COPY|PRINT|MAIL|SUPPORT|SERVICES?|HOBBY|CRAFT|GAME|GAMES|MEDIA|THEATRE|THEATER|PARTY|COMMUNITY|MULTI-?PURPOSE|CHANGE|CHANGING|LOCKERS?|SHOWERS?|SUNROOM|PORCH|ATTIC|BASEMENT|REC|RECREATION|PLAY|MUSIC|ART|STUDIO|CAFE|CAFETERIA|SERVERY|DORM|APARTMENT|UNIT|SALON|CHAPEL|CLINIC|EXAM|NURSE|ADMIN|PRINCIPAL|MANAGER|SECURITY|LOADING|RECEIVING|SHIPPING|WAREHOUSE|SHOP|RETAIL|SALES|DISPLAY)\b/i;

const letters = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length;

/** Clean a candidate line: drop printed areas and stray punctuation. */
export function cleanRoomText(s: string): string {
  return s
    .replace(AREA, ' ')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—:·.,/&]+|[\s\-–—:·.,/&]+$/g, '')
    .trim();
}

/** Could be (part of) a room's name: words, not a note, tag or dimension. */
function nameFragment(s: string): boolean {
  const t = cleanRoomText(s);
  if (t.length < 3 || t.length > 32) return false;
  if (letters(t) < 3) return false;
  // Mostly letters (a room number at the end is fine), with a real word in
  // it: "D101", "W-3A", "TH-1a" and "PT-2" are tags.
  const words = t.replace(/\s+[A-Z]?\d+(?:[.-]\d+)*[A-Z]?$/i, '');
  if (letters(words) / words.replace(/\s/g, '').length < 0.7) return false;
  if (!/[A-Za-z]{3,}/.test(t)) return false;
  if (DIMENSION.test(t) || NOTE.test(t) || STOP.test(t)) return false;
  // Notes are written in lower case; room names in capitals or Title Case.
  if (/^[a-z]/.test(t)) return false;
  // Sentences are notes.
  if (t.split(' ').length > 4) return false;
  return true;
}

/** Plausibly a room's name (not a note, tag, dimension or number). */
export function looksLikeRoomName(s: string): boolean {
  if (!nameFragment(s)) return false;
  const t = cleanRoomText(s);
  // Too generic on its own ("ROOM" over a number on the next line), or a
  // note about several rooms.
  if (/^(rooms?|units?|multi-?family)$/i.test(t) || /\brooms\b/i.test(t)) return false;
  return ROOM_WORD.test(t);
}

/** Where the plan's room labels are, one mark each: a name, its number and
 *  its area stand together. */
export function roomMarks(lines: TextLine[], areas: { x: number; y: number; h: number }[]): { x: number; y: number }[] {
  const all = [...lines.filter((l) => looksLikeRoomName(l.str)).map((l) => ({ x: l.x + l.w / 2, y: l.y + l.h / 2, h: l.h })), ...areas];
  const out: typeof all = [];
  for (const m of all) if (!out.some((o) => Math.hypot(o.x - m.x, o.y - m.y) < 5 * Math.max(o.h, m.h))) out.push(m);
  return out;
}

/** "HOBBY ROOM" → "Hobby Room"; keeps short codes ("WC", "EX.") and mixed case as written. */
export function niceRoomName(s: string): string {
  const t = cleanRoomText(s);
  if (t !== t.toUpperCase()) return t;
  return t
    .split(' ')
    .map((w) => (w.length <= 2 || !/[AEIOUY]/.test(w) ? w : w[0] + w.slice(1).toLowerCase()))
    .join(' ');
}

/**
 * The name printed inside a filled room: text lines whose box (padded by one
 * text height) is partly fill, that read like a name. The biggest text wins
 * (room names are drawn larger than notes), then the one nearest the click.
 * Two name lines stacked under each other ("SUPPORT" / "SERVICES") join.
 */
export function roomNameInRoom(
  lines: TextLine[],
  mask: { data: Uint8Array; width: number; height: number; pointsPerPixel: number },
  click: { x: number; y: number },
): string | null {
  const ppp = mask.pointsPerPixel;
  const inside = (l: TextLine) => {
    const pad = l.h;
    const x0 = Math.max(0, Math.floor((l.x - pad) / ppp));
    const x1 = Math.min(mask.width - 1, Math.ceil((l.x + l.w + pad) / ppp));
    const y0 = Math.max(0, Math.floor((l.y - pad) / ppp));
    const y1 = Math.min(mask.height - 1, Math.ceil((l.y + l.h + pad) / ppp));
    if (x1 < x0 || y1 < y0) return false;
    let hits = 0;
    let total = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        total++;
        if (mask.data[y * mask.width + x]) hits++;
      }
    // Most of the box must be the room: a label half outside belongs next door.
    return total > 0 && hits / total >= 0.35;
  };
  const cands = lines.filter((l) => looksLikeRoomName(l.str) && inside(l));
  if (!cands.length) return null;
  const cx = (l: TextLine) => l.x + l.w / 2;
  const cy = (l: TextLine) => l.y + l.h / 2;
  const dist = (l: TextLine) => Math.hypot(cx(l) - click.x, cy(l) - click.y);
  const maxH = Math.max(...cands.map((l) => l.h));
  const big = cands.filter((l) => l.h >= maxH * 0.85);
  const best = big.reduce((b, l) => (dist(l) < dist(b) ? l : b));
  // A second line of the same name just below (or above) it.
  const partner = lines.find(
    (l) =>
      l !== best &&
      l.h >= best.h * 0.85 &&
      l.h <= best.h * 1.2 &&
      nameFragment(l.str) &&
      inside(l) &&
      Math.abs(cx(l) - cx(best)) < Math.max(best.w, l.w) / 2 + best.h &&
      Math.abs(cy(l) - cy(best)) < best.h * 1.8,
  );
  const ordered = partner ? [best, partner].sort((a, b) => a.y - b.y) : [best];
  return niceRoomName(ordered.map((l) => cleanRoomText(l.str)).join(' '));
}
