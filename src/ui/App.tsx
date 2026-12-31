import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useT } from '../i18n';
import { useLayout } from '../layout/useLayout';
import { startAutosave } from '../state/autosave';
import { openFile, pickAndOpen, reopenLast } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { useView } from '../state/view';
import { handleShortcut } from './commands';
import { ContentPanel } from './ContentPanel';
import { Dialogs, ProjectList } from './Dialogs';
import { Icon } from './Icon';
import { PanelResizer } from './PanelResizer';
import { PropertiesPanel } from './PropertiesPanel';
import { StatusBar } from './StatusBar';
import { StructurePanel } from './StructurePanel';
import { TitleBar } from './TitleBar';
import { Toolbar } from './Toolbar';
import { Workspace } from './Workspace';

export function App() {
  const t = useT();
  const project = useEditor((s) => s.project);
  const [ready, setReady] = useState(false);
  const { leftOpen, rightOpen, leftWidth, rightWidth } = useView();
  const placeholders = useMemo(() => ({ title: t('preview.titlePlaceholder'), journal: t('preview.journalPlaceholder') }), [t]);
  const state = useLayout(project, placeholders);

  useEffect(() => {
    const stop = startAutosave();
    window.addEventListener('keydown', handleShortcut);
    void reopenLast().finally(() => setReady(true));
    return () => {
      stop();
      window.removeEventListener('keydown', handleShortcut);
    };
  }, []);

  const left = project !== null && leftOpen;
  const right = project !== null && rightOpen;
  return (
    <div className="shell">
      <TitleBar />
      <Toolbar />
      <div className="workbench" style={{ '--left': left ? `${leftWidth}px` : '0px', '--right': right ? `${rightWidth}px` : '0px' } as CSSProperties}>
        {project ? (
          <>
            {left && (
              <aside className="panel is-left">
                <StructurePanel project={project} layout={state.layout} />
                <ContentPanel project={project} />
                <PanelResizer side="left" />
              </aside>
            )}
            <Workspace project={project} layout={state.layout} />
            {right && (
              <aside className="panel is-right">
                <PropertiesPanel project={project} />
                <PanelResizer side="right" />
              </aside>
            )}
          </>
        ) : (
          ready && <Start />
        )}
      </div>
      <StatusBar project={project} state={state} />
      <Dialogs />
      <Notice />
      <DropTarget />
    </div>
  );
}

function Start() {
  const t = useT();
  const show = useUi((s) => s.show);
  return (
    <main className="start">
      <section>
        <h1>{t('start.title')}</h1>
        <p className="field-note">{t('start.lead')}</p>
        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={() => show({ kind: 'new' })}>
            <Icon name="new" />
            {t('file.new')}
          </button>
          <button type="button" className="btn" onClick={() => void pickAndOpen('open')}>
            <Icon name="open" />
            {t('start.openFile')}
          </button>
        </div>
        <h2>{t('start.recent')}</h2>
        <ProjectList onEmpty={t('start.none')} />
      </section>
    </main>
  );
}

function Notice() {
  const t = useT();
  const { notice, notify } = useUi();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(null), 5000);
    return () => clearTimeout(timer);
  }, [notice, notify]);
  return (
    <div className="notice-area" role="status">
      {notice && (
        <div className="notice">
          <span>{notice}</span>
          <button type="button" className="tool" aria-label={t('notice.dismiss')} onClick={() => notify(null)}>
            <Icon name="close" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Dropping a project file anywhere opens it. Without this the browser would leave the app to show the file. */
function DropTarget() {
  const t = useT();
  const [over, setOver] = useState(false);
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const onLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setOver(false);
    };
    const onDrop = (event: DragEvent) => {
      setOver(false);
      if (!hasFiles(event)) return;
      event.preventDefault();
      const file = event.dataTransfer?.files[0];
      if (file) void openFile(file, 'open');
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
  return over ? <div className="drop-hint">{t('drop.hint')}</div> : null;
}
