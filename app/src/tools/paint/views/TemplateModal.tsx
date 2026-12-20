import { useState } from 'react';
import { ModalShell } from '../../../components/Modals';
import { deleteTemplate, describeTemplate, loadTemplates, type JobTemplate } from '../templates';

/** Save this job's quote settings as a template (and tidy old ones). */
export default function TemplateModal(props: { defaultName: string; onSave(name: string): void; onClose(): void }) {
  const [name, setName] = useState(props.defaultName);
  const [list, setList] = useState<JobTemplate[]>(() => loadTemplates());
  const clash = list.find((t) => t.name.toLowerCase() === name.trim().toLowerCase());
  return (
    <ModalShell title="Save as a job template" onCancel={props.onClose}>
      <p className="modal-text">
        Start new jobs with this one’s paint codes, quote choices, add-on lines, overhead and options, proposal wording
        and crew notes. Measurements aren’t included.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) props.onSave(name.trim());
        }}
      >
        <label className="np-field">
          <span>Template name</span>
          <input
            autoFocus
            className="np-input big"
            value={name}
            placeholder="e.g. Condo repaint, New build — 2 coats"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {clash && <p className="modal-text tpl-clash">This replaces the template “{clash.name}”.</p>}
        {list.length > 0 && (
          <div className="tpl-list">
            <div className="tpl-list-title">Your templates</div>
            {list.map((t) => (
              <div className="tpl-row" key={t.id}>
                <span>
                  <strong>{t.name}</strong> <span className="tpl-what">{describeTemplate(t)}</span>
                </span>
                <button
                  type="button"
                  className="tool tpl-del"
                  title={`Delete the template “${t.name}”`}
                  onClick={() => {
                    deleteTemplate(t.id);
                    setList(loadTemplates());
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="tool" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="tool go-button" disabled={!name.trim()}>
            {clash ? 'Replace template' : 'Save template'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
