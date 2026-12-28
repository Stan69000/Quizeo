import { toggleMenuMusic, useMenuMusicStatus } from '../lib/menuMusic';

export function MusicButton({ className }: { className: string }) {
  const status = useMenuMusicStatus();
  const icon = status === 'blocked' ? '🎵' : status === 'off' ? '🔇' : '🔊';
  const label = status === 'blocked' ? 'Mettre la musique' : 'Musique';
  return (
    <button className={`${className} music-btn${status === 'blocked' ? ' is-blocked' : ''}`} aria-label={label} aria-pressed={status === 'playing' || status === 'silent'} onClick={toggleMenuMusic}>
      {icon} <span className="music-btn-label">{label}</span>
    </button>
  );
}
