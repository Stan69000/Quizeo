/** Lets the host report a mistake about the current track. */

import { useState } from 'react';
import { QuizTrack } from '../types';
import { sendReport } from '../lib/platform';

const KINDS = [['answer', 'Mauvaise réponse'], ['film', 'Mauvais film ou série'], ['sound', 'Problème de son'], ['other', 'Autre']];

export function ReportButton({ track }: { track: QuizTrack }) {
  const [step, setStep] = useState<'idle' | 'choose' | 'sent' | 'failed'>('idle');

  if (step === 'sent') return <p className="report" role="status">Merci, c'est signalé.</p>;
  if (step !== 'choose') {
    return (
      <div className="report">
        {step === 'failed' && <span role="alert">L'envoi a échoué.</span>}
        <button className="btn-ghost btn-small" onClick={() => setStep('choose')}>Signaler une erreur</button>
      </div>
    );
  }
  return (
    <div className="report" role="group" aria-label="Quel est le problème ?">
      {KINDS.map(([kind, label]) => (
        <button
          key={kind}
          className="btn-ghost btn-small"
          onClick={() => sendReport(track, kind).then(() => setStep('sent')).catch(() => setStep('failed'))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
