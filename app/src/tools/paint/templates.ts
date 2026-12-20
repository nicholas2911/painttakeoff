/** Paint's part of job templates: the per-project rows it keeps (copied
 *  into a template) and how it describes them. The template store is core
 *  (src/templates.ts). */

/** Per-project rows a template carries (key = prefix + project id). */
export const TEMPLATE_PREFIXES = [
  'pt:v1:paintcodes:',
  'pt:v1:quoteoverrides:',
  'pt:v1:addons:',
  'pt:v1:proposal:',
  'pt:v1:workorder-notes:',
  'pt:v1:quoteextras:',
] as const;

export const PAINT_TEMPLATE_BLURB =
  'Start new jobs with this one’s paint codes, quote choices, add-on lines, overhead and options, proposal wording and crew notes.';

/** Paint's parts of a template, in words ("3 paint codes", "quote settings"…). */
export function describePaintTemplate(data: Record<string, string>): string[] {
  const parts: string[] = [];
  const count = (prefix: string) => {
    try {
      const v = JSON.parse(data[prefix] ?? 'null');
      return Array.isArray(v) ? v.length : v ? 1 : 0;
    } catch {
      return 0;
    }
  };
  const codes = count('pt:v1:paintcodes:');
  const addOns = count('pt:v1:addons:');
  if (codes) parts.push(`${codes} paint code${codes === 1 ? '' : 's'}`);
  if (data['pt:v1:quoteoverrides:'] && data['pt:v1:quoteoverrides:'] !== '{}') parts.push('quote settings');
  if (data['pt:v1:quoteextras:']) parts.push('overhead & options');
  if (addOns) parts.push(`${addOns} add-on line${addOns === 1 ? '' : 's'}`);
  if (data['pt:v1:proposal:']) parts.push('proposal wording');
  if (data['pt:v1:workorder-notes:']) parts.push('crew notes');
  return parts;
}
