/** Asks the host to sign in before showing the app. Only used on the web. */

import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { Confetti, Crowd, StringLights } from './PartyScene';
import { getWebConfig, login } from '../lib/platform';

const SIGN_IN_ERRORS: Record<string, string> = {
  NOT_ALLOWED: "Ton compte n'a pas accès à Quizeo.",
  EXPIRED: 'La connexion a expiré. Réessaie.',
  REFUSED: 'La connexion a été annulée.',
  UNAVAILABLE: 'Le service de connexion ne répond pas. Réessaie dans un instant.',
};
const params = new URLSearchParams(window.location.search);
const backup = params.has('secours');
const signInError = params.get('erreur');

const GateScene = ({ children }: { children: ReactNode }) => (
  <div className="qz-home"><div className="qz-poster"><StringLights /><Confetti /><Crowd />{children}</div></div>
);

export function WebGate({ children }: { children: ReactNode }) {
  const [access, setAccess] = useState<'checking' | 'sso' | 'code' | 'open'>('checking');
  const [code, setCode] = useState('');
  const [error, setError] = useState(signInError ? SIGN_IN_ERRORS[signInError] ?? SIGN_IN_ERRORS.UNAVAILABLE : '');

  useEffect(() => {
    getWebConfig()
      .then((c) => setAccess(c.authenticated ? 'open' : c.sso && !backup ? 'sso' : 'code'))
      .catch((e: Error) => { setError(e.message); setAccess('code'); });
  }, []);

  if (access === 'open') return children;
  if (access === 'checking') return null;

  if (access === 'sso') {
    return (
      <GateScene><div className="web-gate">
        <h1 className="qz-title">Quizeo</h1>
        {error && <p className="web-gate-error" role="alert">{error}</p>}
        <a className="btn-primary btn-large" href="/auth/login">Se connecter</a>
        <a href="/">Rejoindre une partie avec un code</a>
        <a href="/demo">Voir la démo</a>
      </div></GateScene>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    login(code).then(() => setAccess('open')).catch((err: Error) => setError(err.message));
  };

  return (
    <GateScene><form className="web-gate" onSubmit={submit}>
      <h1 className="qz-title">Quizeo</h1>
      <label htmlFor="host-code">Code hôte</label>
      <input
        id="host-code"
        className="input"
        type="password"
        autoComplete="current-password"
        autoFocus
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      {error && <p className="web-gate-error" role="alert">{error}</p>}
      <button className="btn-primary btn-large" disabled={!code}>Créer une partie</button>
      <a href="/">Rejoindre une partie avec un code</a>
        <a href="/demo">Voir la démo</a>
    </form></GateScene>
  );
}
