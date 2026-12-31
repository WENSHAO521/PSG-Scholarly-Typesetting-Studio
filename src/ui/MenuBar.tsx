import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '../i18n';
import { keyLabel, useMenus, type Command, type Menu } from './commands';
import { Icon } from './Icon';

/** A desktop menu bar: arrow keys move, Escape closes, and an open bar follows the pointer from menu to menu. */
export function MenuBar() {
  const t = useT();
  const menus = useMenus();
  const [open, setOpen] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (open === null) return;
    const close = (event: PointerEvent) => {
      if (!bar.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const focusTitle = (index: number) => bar.current?.querySelectorAll<HTMLButtonElement>('.menu-title')[index]?.focus();
  const goTo = (index: number) => {
    const next = (index + menus.length) % menus.length;
    setCurrent(next);
    focusTitle(next);
    if (open !== null) setOpen(next);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') goTo(current + 1);
    else if (event.key === 'ArrowLeft') goTo(current - 1);
    else if (event.key === 'Escape' && open !== null) {
      setOpen(null);
      focusTitle(current);
    } else if (event.key === 'ArrowDown' && open === null) setOpen(current);
    else return;
    event.preventDefault();
  };

  return (
    <div className="menubar" role="menubar" aria-label={t('menu.bar')} ref={bar} onKeyDown={onKeyDown}>
      {menus.map((menu, i) => (
        <div className="menu" key={menu.id} role="none">
          <button
            type="button"
            className="menu-title"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            tabIndex={i === current ? 0 : -1}
            onClick={() => {
              setCurrent(i);
              setOpen(open === i ? null : i);
            }}
            onPointerEnter={() => {
              if (open === null || open === i) return;
              setCurrent(i);
              setOpen(i);
            }}
          >
            {menu.label}
          </button>
          {open === i && <MenuList menu={menu} onDone={() => setOpen(null)} />}
        </div>
      ))}
    </div>
  );
}

function MenuList({ menu, onDone }: { menu: Menu; onDone: () => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('.menu-item:not(:disabled)')?.focus();
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Tab') return onDone();
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const items = [...list.current!.querySelectorAll<HTMLElement>('.menu-item:not(:disabled)')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };
  return (
    <div className="menu-list" role="menu" aria-label={menu.label} ref={list} onKeyDown={onKeyDown}>
      {menu.entries.map((entry, i) => {
        if (entry === 'separator') return <div key={i} className="menu-separator" role="separator" />;
        if ('heading' in entry)
          return (
            <div key={i} className="menu-heading" role="presentation">
              {entry.heading}
            </div>
          );
        return <MenuItem key={i} command={entry} onDone={onDone} />;
      })}
    </div>
  );
}

function MenuItem({ command, onDone }: { command: Command; onDone: () => void }) {
  const { label, keys, disabled, checked, choice } = command;
  const role = checked === undefined ? 'menuitem' : choice ? 'menuitemradio' : 'menuitemcheckbox';
  return (
    <button
      type="button"
      className="menu-item"
      role={role}
      aria-checked={checked}
      disabled={disabled}
      tabIndex={-1}
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => {
        onDone();
        command.run();
      }}
    >
      <span className="menu-check">{checked && <Icon name="check" />}</span>
      <span className="menu-label">{label}</span>
      {keys && <kbd>{keyLabel(keys)}</kbd>}
    </button>
  );
}
