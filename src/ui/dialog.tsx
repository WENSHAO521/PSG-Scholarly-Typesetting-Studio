import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '../i18n';
import { useUi } from '../state/ui';
import { Icon } from './Icon';

export function Dialog({ title, size, children, actions, onSubmit, onClose }: { title: string; size?: 'wide' | 'full'; children: ReactNode; actions?: ReactNode; onSubmit?: () => void; onClose?: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = onClose ?? (() => useUi.getState().show(null));
  useEffect(() => {
    const element = ref.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog className={`dialog${size ? ` is-${size}` : ''}`} ref={ref} aria-labelledby={id} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.();
        }}
      >
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="tool" aria-label={t('common.close')} title={t('common.close')} onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        <div className="dialog-body">{children}</div>
        {actions && <footer>{actions}</footer>}
      </form>
    </dialog>
  );
}

export const CancelButton = () => {
  const t = useT();
  return (
    <button type="button" className="btn" onClick={() => useUi.getState().show(null)}>
      {t('common.cancel')}
    </button>
  );
};
