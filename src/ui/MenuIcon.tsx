const paths = {
  settings: 'M9 3l1-1h4l1 3 2 1 3-.6 2 3.6-2 2v2l2 2-2 3.6-3-.6-2 1-1 3h-4l-1-3-2-1-3 .6L2 15l2-2v-2L2 9l2-3.6 3 .6 2-1z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  menu: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  close: 'M5 5l14 14M19 5L5 19',
  general: 'M3 6h5m4 0h9M8 3v6h4V3zM3 17h10m4 0h4M13 14v6h4v-6z',
  controls: 'M3 5h18v14H3z M6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15.5h8',
  display: 'M2 4h20v13H2zM8 21h8m-4 0v-4',
  diagnostics: 'M2 13h5l3-9 4 16 3-10 2 3h3',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a8 6 0 0 1 16 0v2z',
  back: 'M10 5l-7 7 7 7m-7-7h13q5 0 5 5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  play: 'M6 3l14 9-14 9z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  forward: 'M8 5l7 7-7 7',
  route: 'M2 5l7-2 6 2 7-2v16l-7 2-6-2-7 2z M9 3v16m6-14v16',
} as const;

export function MenuIcon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]}/>
  </svg>;
}
