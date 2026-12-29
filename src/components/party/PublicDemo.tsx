/** The demo, for those who have no code: the only part of the host app open to everybody. */

import { DemoScreen } from './DemoScreen';

export const PublicDemo = () => <div className="app"><DemoScreen visitor onExit={() => window.location.assign('/')} /></div>;
