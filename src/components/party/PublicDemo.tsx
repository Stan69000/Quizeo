/** The demo, for those who have no code: the only part of the host app open to everybody. */

import { DemoScreen } from './DemoScreen';

/** In a frame of the public page, next to the form that joins a game. */
const framed = window.self !== window.top;

export const PublicDemo = () => <div className="app"><DemoScreen visitor framed={framed} onExit={() => window.location.assign('/')} /></div>;
