import { useMemo } from 'react';
import { renderSVG } from 'uqr';

/** QR code drawn locally, so nothing is sent to a third-party service. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const src = useMemo(() => `data:image/svg+xml,${encodeURIComponent(renderSVG(text, { border: 2 }))}`, [text]);
  return <img className="qr-code" src={src} alt={label} />;
}
