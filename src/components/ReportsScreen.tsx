/** Reported mistakes and the corrections applied to them. Web only. */

import { FormEvent, useEffect, useState } from 'react';
import { ReportsData, getReports, updateReports } from '../lib/platform';

const KIND_LABEL: Record<string, string> = {
  answer: 'mauvaise réponse', film: 'mauvais film ou série', sound: 'problème de son', other: 'autre',
};

interface Draft { id: string; title: string; artist: string; film: string | null; excluded: boolean; was: string }

function Editor({ initial, onSave, onCancel, cancelLabel }: {
  initial: Draft; onSave: (d: Draft) => void; onCancel: () => void; cancelLabel: string;
}) {
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const submit = (e: FormEvent) => { e.preventDefault(); onSave(draft); };

  return (
    <form className="reports-form" onSubmit={submit}>
      <label>Titre<input className="input" required value={draft.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <label>Artiste<input className="input" required value={draft.artist} onChange={(e) => set({ artist: e.target.value })} /></label>
      <label className="reports-check">
        <input type="checkbox" checked={draft.film !== null} onChange={(e) => set({ film: e.target.checked ? initial.film ?? '' : null })} />
        Corriger le film ou la série
      </label>
      {draft.film !== null && (
        <label>Film, série ou dessin animé (vide s'il n'y en a pas)
          <input className="input" value={draft.film} onChange={(e) => set({ film: e.target.value })} />
        </label>
      )}
      <label className="reports-check">
        <input type="checkbox" checked={draft.excluded} onChange={(e) => set({ excluded: e.target.checked })} />
        Ne plus jamais jouer ce morceau
      </label>
      <audio controls preload="none" src={`/api/preview/${draft.id}`} />
      <div className="reports-actions">
        <button className="btn-primary">Enregistrer</button>
        <button type="button" className="btn-ghost" onClick={onCancel}>{cancelLabel}</button>
      </div>
    </form>
  );
}

export function ReportsScreen({ onExit }: { onExit: () => void }) {
  const [data, setData] = useState<ReportsData | null>(null);
  const [error, setError] = useState('');

  const run = (request: Promise<ReportsData>) => {
    setError('');
    request.then(setData).catch((e: Error) => setError(e.message));
  };
  useEffect(() => run(getReports()), []);

  return (
    <div className="screen quiz-screen">
      <div className="quiz-header">
        <button className="btn-ghost" onClick={onExit}>← Retour</button>
        <h1 className="quiz-title">Signalements</h1>
        <div style={{ width: 80 }} />
      </div>
      <div className="quiz-body">
        {error && <p className="web-gate-error" role="alert">{error}</p>}
        {data && data.reports.length === 0 && <p className="quiz-hint">Aucune erreur signalée.</p>}
        {data?.reports.map((r) => (
          <section key={`${r.id}-${r.at}`} className="reports-card">
            <h2>{r.title} — {r.artist}</h2>
            <p>
              {r.film && `Film ou série affiché : ${r.film}. `}
              Signalé : {Object.entries(r.kinds).map(([kind, n]) => `${KIND_LABEL[kind]}${n > 1 ? ` (${n} fois)` : ''}`).join(', ')}
            </p>
            <Editor
              initial={{ id: r.id, title: r.title, artist: r.artist, film: r.kinds.film ? r.film : null, excluded: false, was: `${r.title} — ${r.artist}` }}
              onSave={(d) => run(updateReports({ action: 'correct', ...d }))}
              onCancel={() => run(updateReports({ action: 'dismiss', id: r.id }))}
              cancelLabel="Rien à corriger"
            />
          </section>
        ))}
        {data && data.corrections.length > 0 && <h2 className="reports-heading">Corrections en place</h2>}
        {data?.corrections.map((c) => (
          <details key={`${c.id}-${c.at}`} className="reports-card">
            <summary>{c.was}{c.excluded ? ' (retiré du jeu)' : ''}</summary>
            <Editor
              initial={c}
              onSave={(d) => run(updateReports({ action: 'correct', ...d }))}
              onCancel={() => run(updateReports({ action: 'undo', id: c.id }))}
              cancelLabel="Annuler la correction"
            />
          </details>
        ))}
        <p className="quiz-hint">Une correction s'applique au prochain chargement d'une playlist.</p>
      </div>
    </div>
  );
}
