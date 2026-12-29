import { useEscape } from '../useEscape';
import { useState } from 'react';
import { FolderIcon } from './icons';
import { describeTemplate, loadTemplates } from '../templates';

const nameFrom = (files: File[]) => files[0]?.name.replace(/\.pdf$/i, '') ?? '';

/** New project: name / company / notes / the plan PDF. One calm modal.
 *  In edit mode (existing project), the PDF section is hidden. */
export default function NewProjectModal(props: {
  /** The plan PDFs picked so far. */
  files: File[];
  /** The trade it opens in, when there is more than one. */
  trade?: string;
  edit?: { name: string; company: string; notes: string; due: string };
  onPickFile(): void;
  onRemoveFile?(index: number): void;
  onCancel(): void;
  onCreate(name: string, company: string, notes: string, due: string, templateId?: string): void;
}) {
  useEscape(props.onCancel);
  const [templates] = useState(() => loadTemplates());
  const [templateId, setTemplateId] = useState('');
  const picked = templates.find((t) => t.id === templateId);
  // Until it is typed in, the name follows the first PDF.
  const [typed, setTyped] = useState<string | null>(props.edit?.name ?? null);
  const name = typed ?? nameFrom(props.files);
  const [company, setCompany] = useState(props.edit?.company ?? '');
  const [notes, setNotes] = useState(props.edit?.notes ?? '');
  const [due, setDue] = useState(props.edit?.due ?? '');
  const editing = !!props.edit;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onCancel()}>
      <div className="modal">
        <div className="modal-title">{editing ? 'Edit project' : 'New project'}</div>
        {!editing && props.trade && (
          <p className="modal-text np-trade">
            Opens in <strong>{props.trade}</strong>. The tabs at the top of the plan switch trades any time.
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && (editing || props.files.length))
              props.onCreate(name.trim(), company.trim(), notes.trim(), due, templateId || undefined);
          }}
        >
          <label className="np-field">
            <span>Name of project</span>
            <input
              autoFocus
              className="np-input big"
              value={name}
              placeholder="e.g. Summerville Pines repaint"
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          <label className="np-field">
            <span>Project manager / company</span>
            <input
              className="np-input"
              value={company}
              placeholder="Optional"
              onChange={(e) => setCompany(e.target.value)}
            />
          </label>
          <label className="np-field">
            <span>Bid due (optional)</span>
            <input type="date" className="np-input" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label className="np-field">
            <span>Notes</span>
            <textarea
              className="np-input"
              rows={3}
              value={notes}
              placeholder="Anything about this job — client quirks, deadlines, colours…"
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          {!editing && templates.length > 0 && (
            <label className="np-field">
              <span>Start from</span>
              <select className="np-input" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">Blank — your Price Book</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    Template: {t.name}
                  </option>
                ))}
              </select>
              {picked && <span className="np-hint">{describeTemplate(picked)}</span>}
            </label>
          )}
          {!editing && (
          <div className="np-file">
            {props.files.map((file, i) => (
              <span className="np-file-row" key={`${file.name}:${file.size}:${i}`}>
                <span className="np-file-name" title={file.name}>📄 {file.name}</span>
                <button type="button" className="unit-switch" aria-label={`Take out ${file.name}`} onClick={() => props.onRemoveFile?.(i)}>
                  Take out
                </button>
              </span>
            ))}
            <button type="button" className="tool" onClick={props.onPickFile}>
              <FolderIcon /> {props.files.length ? 'Add another file' : 'Pick the plan (PDF or photo)'}
            </button>
          </div>
          )}
          {!editing && !(name.trim() && props.files.length) && (
            <p className="np-hint np-needs">{props.files.length ? 'Give the project a name to go on.' : 'Pick the plan to go on: a PDF, or a photo of the drawing. You can pick several at once.'}</p>
          )}
          <div className="modal-actions">
            <button type="button" className="tool" onClick={props.onCancel}>
              Cancel
            </button>
            <button type="submit" className="tool go-button" disabled={!name.trim() || (!editing && !props.files.length)}>
              {editing ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
