/** Shown only while the browser blocks the sound, which it does after a reload until somebody touches the page. */

import { useEffect, useState } from 'react';
import { getAudioCtx } from '../../lib/sound';

const isBlocked = () => { try { return getAudioCtx().state !== 'running'; } catch { return false; } };

export function SoundGate() {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setBlocked(isBlocked()), 400);
    return () => window.clearInterval(timer);
  }, []);
  return blocked ? <button className="pg-btn" onClick={() => setBlocked(isBlocked())}>Activer le son de cet écran</button> : null;
}
