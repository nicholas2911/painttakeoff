/**
 * Job templates: a project's quote settings — paint codes, this-quote
 * choices (paint grade, prep, ladders…), standard add-on lines, overhead,
 * proposal wording and crew notes — saved under a name, to start new jobs
 * from. Measurements never go in a template.
 */
const KEY = 'pt:v1:templates';

/** Per-project rows a template carries (key = prefix + project id). */
export const TEMPLATE_PREFIXES = [
  'pt:v1:paintcodes:',
  'pt:v1:quoteoverrides:',
  'pt:v1:addons:',
  'pt:v1:proposal:',
  'pt:v1:workorder-notes:',
  'pt:v1:quoteextras:',
] as const;

export interface JobTemplate {
  id: string;
  name: string;
  createdAt: number;
  /** prefix → saved value */
  data: Record<string, string>;
}

export function loadTemplates(): JobTemplate[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as JobTemplate[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTemplates(list: JobTemplate[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* the status bar says when storage is full */
  }
}

/** Save the project's settings as a template (same name = replace it). */
export function saveTemplateFrom(projectId: string, name: string): JobTemplate {
  const data: Record<string, string> = {};
  for (const prefix of TEMPLATE_PREFIXES) {
    const v = localStorage.getItem(prefix + projectId);
    if (v !== null) data[prefix] = v;
  }
  const list = loadTemplates();
  const same = list.find((t) => t.name.toLowerCase() === name.toLowerCase());
  const t: JobTemplate = {
    id: same?.id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    createdAt: Date.now(),
    data,
  };
  saveTemplates([t, ...list.filter((x) => x.id !== t.id)]);
  return t;
}

export function deleteTemplate(id: string): void {
  saveTemplates(loadTemplates().filter((t) => t.id !== id));
}

/** Write a template's settings into a (new) project. */
export function applyTemplate(templateId: string, projectId: string): boolean {
  const t = loadTemplates().find((x) => x.id === templateId);
  if (!t) return false;
  for (const [prefix, v] of Object.entries(t.data)) {
    if ((TEMPLATE_PREFIXES as readonly string[]).includes(prefix)) {
      try {
        localStorage.setItem(prefix + projectId, v);
      } catch {
        /* storage full: the status bar says so */
      }
    }
  }
  return true;
}

/** What a template holds, in words: "3 paint codes · 2 add-on lines · proposal text". */
export function describeTemplate(t: JobTemplate): string {
  const parts: string[] = [];
  const count = (prefix: string) => {
    try {
      const v = JSON.parse(t.data[prefix] ?? 'null');
      return Array.isArray(v) ? v.length : v ? 1 : 0;
    } catch {
      return 0;
    }
  };
  const codes = count('pt:v1:paintcodes:');
  const addOns = count('pt:v1:addons:');
  if (codes) parts.push(`${codes} paint code${codes === 1 ? '' : 's'}`);
  if (t.data['pt:v1:quoteoverrides:'] && t.data['pt:v1:quoteoverrides:'] !== '{}') parts.push('quote settings');
  if (t.data['pt:v1:quoteextras:']) parts.push('overhead & options');
  if (addOns) parts.push(`${addOns} add-on line${addOns === 1 ? '' : 's'}`);
  if (t.data['pt:v1:proposal:']) parts.push('proposal wording');
  if (t.data['pt:v1:workorder-notes:']) parts.push('crew notes');
  return parts.length ? parts.join(' · ') : 'your Price Book as it is';
}
