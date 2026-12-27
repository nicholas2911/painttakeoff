import { useMemo, useState } from 'react';
import { ModalShell } from './Modals';
import { recentFirst, type ProjectMeta } from '../pdf/projectStore';

/** Ctrl+O: go straight to another project. */
export default function ProjectSwitcher(props: {
  projects: ProjectMeta[];
  currentId: string | null;
  onOpen(id: string): void;
  onNew(): void;
  onClose(): void;
}) {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(0);
  const list = useMemo(() => recentFirst(props.projects).filter((p) => p.id !== props.currentId), [props.projects, props.currentId]);
  const t = q.trim().toLowerCase();
  const matches = t ? list.filter((p) => p.name.toLowerCase().includes(t) || p.company.toLowerCase().includes(t)) : list;
  const sel = Math.min(pick, Math.max(0, matches.length - 1));

  return (
    <ModalShell title="Open another project" onCancel={props.onClose}>
      <input
        className="np-input jump-input"
        autoFocus
        aria-label="Find a project"
        placeholder="Type part of its name"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPick(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setPick(Math.min(matches.length - 1, sel + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setPick(Math.max(0, sel - 1));
          } else if (e.key === 'Enter' && matches[sel]) props.onOpen(matches[sel].id);
        }}
      />
      <div className="jump-list" role="listbox">
        {matches.length === 0 && <div className="jump-empty">{t ? `No project matches “${q}”.` : 'No other projects yet.'}</div>}
        {matches.slice(0, 50).map((p, i) => (
          <button key={p.id} role="option" aria-selected={i === sel} className={`jump-row ${i === sel ? 'sel' : ''}`} onMouseEnter={() => setPick(i)} onClick={() => props.onOpen(p.id)}>
            <span className="jump-label">{p.name}</span>
            <span className="jump-meta">{p.company || `${p.pages.length} pages`}</span>
          </button>
        ))}
      </div>
      <div className="modal-actions">
        <button className="tool" onClick={props.onClose}>
          Close
        </button>
        <button className="tool" onClick={props.onNew}>
          New project
        </button>
      </div>
    </ModalShell>
  );
}
