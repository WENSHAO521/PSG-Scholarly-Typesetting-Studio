import { create } from 'zustand';

/** Window layout: how the workspace is arranged, never part of the project. */
const KEY = 'psgsts.view';
export const PANEL = { left: { min: 280, max: 640, initial: 372 }, right: { min: 240, max: 640, initial: 288 } } as const;
export type Side = keyof typeof PANEL;
export const ZOOM = { min: 0.25, max: 4 } as const;
export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
export type PropertyTab = 'layout' | 'master' | 'check' | 'original';
export type ZoomMode = 'width' | 'page' | number;

interface Saved {
  leftWidth: number;
  rightWidth: number;
  leftOpen: boolean;
  rightOpen: boolean;
  zoom: ZoomMode;
  /** Two pages beside each other. */
  spread: boolean;
  thumbnails: boolean;
  /** Outlines of the type area and its columns. */
  guides: boolean;
}

interface ViewState extends Saved {
  /** The scale actually shown, reported by the workspace; differs from `zoom` in the two fit modes. */
  scale: number;
  page: number;
  count: number;
  /** A page to scroll to, and how far down it in points. A new object each time, so asking twice works twice. */
  goal: { page: number; y?: number } | null;
  goTo: (page: number, y?: number) => void;
  switchOn: (what: 'spread' | 'thumbnails' | 'guides', on?: boolean) => void;
  setWidth: (side: Side, width: number) => void;
  toggle: (side: Side) => void;
  setZoom: (zoom: ZoomMode) => void;
  zoomBy: (direction: 1 | -1) => void;
  /** Which properties are shown; `original` only exists for imported projects. */
  tab: PropertyTab;
  setTab: (tab: PropertyTab) => void;
  /** Opens the panel as well. */
  showTab: (tab: PropertyTab) => void;
  report: (state: Partial<Pick<ViewState, 'scale' | 'page' | 'count'>>) => void;
}

const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, value));
const number = (value: unknown, fallback: number, range: { min: number; max: number }) => (typeof value === 'number' && Number.isFinite(value) ? clamp(value, range) : fallback);

function load(): Saved {
  let saved: Partial<Record<keyof Saved, unknown>> = {};
  try {
    saved = (JSON.parse(localStorage.getItem(KEY) ?? '{}') as typeof saved | null) ?? {};
  } catch {
    // Unreadable preferences fall back to the defaults.
  }
  return {
    leftWidth: number(saved.leftWidth, PANEL.left.initial, PANEL.left),
    rightWidth: number(saved.rightWidth, PANEL.right.initial, PANEL.right),
    leftOpen: saved.leftOpen !== false,
    rightOpen: saved.rightOpen !== false,
    spread: saved.spread === true,
    thumbnails: saved.thumbnails === true,
    guides: saved.guides === true,
    zoom: saved.zoom === 'page' || saved.zoom === 'width' ? saved.zoom : number(saved.zoom, 0, ZOOM) || 'width',
  };
}

export const useView = create<ViewState>((set, get) => {
  const save = (change: Partial<Saved>) => {
    set(change);
    const { leftWidth, rightWidth, leftOpen, rightOpen, zoom, spread, thumbnails, guides } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ leftWidth, rightWidth, leftOpen, rightOpen, zoom, spread, thumbnails, guides }));
    } catch {
      // Only affects the next visit.
    }
  };
  return {
    ...load(),
    scale: 1,
    page: 1,
    count: 1,
    goal: null,
    goTo: (page, y) => set({ goal: { page: Math.min(get().count, Math.max(1, Math.round(page))), y } }),
    switchOn: (what, on = !get()[what]) => save({ [what]: on }),
    tab: 'layout',
    setTab: (tab) => set({ tab }),
    showTab: (tab) => {
      save({ rightOpen: true, ...(tab === 'original' && get().rightWidth < 380 && { rightWidth: 420 }) });
      set({ tab });
    },
    setWidth: (side, width) => save(side === 'left' ? { leftWidth: clamp(Math.round(width), PANEL.left) } : { rightWidth: clamp(Math.round(width), PANEL.right) }),
    toggle: (side) => save(side === 'left' ? { leftOpen: !get().leftOpen } : { rightOpen: !get().rightOpen }),
    setZoom: (zoom) => save({ zoom }),
    zoomBy: (direction) => {
      const { scale } = get();
      const next = direction > 0 ? ZOOM_STEPS.find((s) => s > scale + 0.01) : ZOOM_STEPS.findLast((s) => s < scale - 0.01);
      if (next) save({ zoom: next });
    },
    report: (state) => {
      const now = get();
      if ((['scale', 'page', 'count'] as const).some((key) => state[key] !== undefined && state[key] !== now[key])) set(state);
    },
  };
});
