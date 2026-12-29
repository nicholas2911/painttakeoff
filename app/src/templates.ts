/**
 * Job templates: a project's settings for each trade tool (Paint: paint
 * codes, quote choices, add-on lines, overhead, proposal wording, crew
 * notes) saved under a name, to start new jobs from. Measurements never go
 * in a template. Which rows are copied comes from the tools.
 */
import { TOOLS, toolsInUse } from './tools/registry';
import { crewNotesPrefix, proposalForTemplate, proposalPrefix } from './tools/shared/proposal';

const KEY = 'pt:v1:templates';

/** Every trade's proposal wording and crew notes (Paint and General
 *  Contractor keep theirs in rows of their own). */
const PAPERWORK = TOOLS.flatMap((t) => [proposalPrefix(t.id), crewNotesPrefix(t.id)]);

/** A saved row as a template keeps it (its tool may drop job-only parts). */
function forTemplate(prefix: string, value: string): string {
  if (PAPERWORK.includes(prefix)) return prefix.includes(':tradeproposal:') ? proposalForTemplate(value) : value;
  const tool = TOOLS.find((t) => t.projectKeyPrefixes.includes(prefix));
  return tool?.forTemplate ? tool.forTemplate(prefix, value) : value;
}

/** Per-project rows a template carries (key = prefix + project id). */
function templatePrefixes(): string[] {
  return [...TOOLS.flatMap((t) => t.projectKeyPrefixes), ...PAPERWORK];
}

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
  for (const prefix of templatePrefixes()) {
    const v = localStorage.getItem(prefix + projectId);
    if (v !== null) data[prefix] = forTemplate(prefix, v);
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
    if (templatePrefixes().includes(prefix)) {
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
  const parts = TOOLS.flatMap((tool) => tool.describeTemplate?.(t.data) ?? []);
  if (PAPERWORK.some((p) => p in t.data) && !parts.includes('proposal text')) parts.push('proposal text');
  return parts.length ? parts.join(' · ') : 'your Price Book as it is';
}

/** What saving a template keeps, for the Save window. */
export function templateBlurb(): string {
  return toolsInUse().map((t) => t.templateBlurb).filter(Boolean).join(' ');
}
