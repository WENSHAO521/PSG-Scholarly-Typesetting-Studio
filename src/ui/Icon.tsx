/** Line icons on a 16-unit grid. Several shapes come from PSG Book Cover Studio, src/ui/fields.tsx (AGPL-3.0-only, © 2026 Panorama Scholarly Group Limited). */
const PATHS = {
  up: 'M4 10l4-4 4 4',
  down: 'M4 6l4 4 4-4',
  close: 'M4 4l8 8M12 4l-8 8',
  undo: 'M5 4L2 7l3 3M2 7h8a4 4 0 010 8H7',
  redo: 'M11 4l3 3-3 3M14 7H6a4 4 0 000 8h3',
  plus: 'M8 3v10M3 8h10',
  minus: 'M3 8h10',
  sun: 'M8 4.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M13 3l-1 1M4 12l-1 1',
  moon: 'M13.8 10.2A6 6 0 015.8 2.2a6 6 0 108 8z',
  monitor: 'M2 3h12v8H2zM8 11v3M5 14h6',
  check: 'M3 8.5l3 3 7-7',
  alert: 'M8 2l6.5 11.5h-13zM8 6.5v3M8 11.4v.2',
  new: 'M4 1.5h5L12.5 5v9.5h-9v-13zM9 1.5V5h3.5M8 7.5v4M6 9.5h4',
  open: 'M1.5 13V3.5h4l1.5 2h6V7M1.5 13l2-6h11.5l-2 6z',
  save: 'M2.5 2.5h9l2 2v9h-11zM5 2.5v4h5v-4M5 13.5V9.5h6v4',
  export: 'M8 10V2M5 5l3-3 3 3M2.5 9.5v4h11v-4',
  left: 'M2 3h12v10H2zM6 3v10',
  right: 'M2 3h12v10H2zM10 3v10',
  trash: 'M3 4.5h10M6.5 4.5v-2h3v2M4.5 4.5l.5 9h6l.5-9',
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

/** The product mark: a page with its text block, on the red seal shared by PSG publishing tools. Same drawing as public/favicon.svg. */
export const Mark = () => (
  <svg className="mark" width="20" height="20" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="8" y="4" width="48" height="56" rx="5" fill="#c8102e" />
    <path d="M18 17h28v5H18zM18 29h28v3H18zM18 36h28v3H18zM18 43h18v3H18z" fill="#fff" />
  </svg>
);
