import { Component, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useLocale, useT } from '../i18n';
import { openDesigner, previewProject, useDesigner } from '../state/designer';
import { openMasterFile } from '../state/masters';
import { useResult } from '../state/result';
import { useTypeset } from '../typeset/useTypeset';
import { flushSave, startAutosave } from '../state/autosave';
import { chooseManuscript, useImport } from '../state/manuscript';
import { openDropped, pickAndOpen, reopenLast } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { useView } from '../state/view';
import { handleShortcut } from './commands';
import { ContentPanel } from './ContentPanel';
import { DesignerPanel } from './DesignerPanel';
import { Dialogs, ProjectList } from './Dialogs';
import { Icon } from './Icon';
import { ImportView } from './ImportView';
import { PanelResizer } from './PanelResizer';
import { PropertiesPanel } from './PropertiesPanel';
import { StatusBar } from './StatusBar';
import { StructurePanel } from './StructurePanel';
import { BoardStyle } from './style';
import { StylePanel } from './StylePanel';
import { TitleBar } from './TitleBar';
import { Toolbar } from './Toolbar';
import { Workspace } from './Workspace';

export function App() {
  const t = useT();
  const locale = useLocale();
  const opened = useEditor((s) => s.project);
  const designer = useDesigner();
  // On the drawing board, the pages show the master instead of the article's own design.
  const project = useMemo(() => (designer.open && designer.board ? previewProject(designer.board, designer.preview, opened, locale) : opened), [designer.open, designer.board, designer.preview, opened, locale]);
  const designing = designer.open && designer.board !== null;
  const [ready, setReady] = useState(false);
  const { leftOpen, rightOpen, leftWidth, rightWidth } = useView();
  const placeholders = useMemo(() => ({ title: t('preview.titlePlaceholder'), image: t('preview.imagePlaceholder') }), [t]);
  const state = useTypeset(project, placeholders);
  useEffect(() => useResult.setState({ ...state, project }), [state, project]);

  useEffect(() => {
    const stop = startAutosave();
    window.addEventListener('keydown', handleShortcut);
    void reopenLast().finally(() => setReady(true));
    return () => {
      stop();
      window.removeEventListener('keydown', handleShortcut);
    };
  }, []);

  const importing = useImport((s) => s.current !== null);
  const left = project !== null && leftOpen;
  const right = project !== null && rightOpen;
  return (
    <div className="shell">
      <TitleBar />
      <Toolbar />
      {importing && <ImportView />}
      <div className="workbench" hidden={importing} style={{ '--left': left ? `${leftWidth}px` : '0px', '--right': right ? `${rightWidth}px` : '0px' } as CSSProperties}>
        {project ? (
          <>
            {left && (
              <aside className="panel is-left">
                {designing ? (
                  <DesignerPanel />
                ) : (
                  <>
                    <StructurePanel project={project} result={state.result} />
                    <ContentPanel project={project} />
                  </>
                )}
                <PanelResizer side="left" />
              </aside>
            )}
            <Workspace project={project} result={state.result} busy={state.busy} error={state.error} designing={designing} />
            {right && (
              <aside className="panel is-right">
                {designing ? (
                  <section className="properties" aria-label={t('designer.settings')}>
                    <div className="panel-scroll">
                      <BoardStyle board={designer.board!}>
                        <StylePanel language={project.article.language} />
                      </BoardStyle>
                    </div>
                  </section>
                ) : (
                  <PropertiesPanel project={project} />
                )}
                <PanelResizer side="right" />
              </aside>
            )}
          </>
        ) : (
          ready && <Start />
        )}
      </div>
      <StatusBar project={project} />
      <Dialogs />
      <Notice />
      <DropTarget />
    </div>
  );
}

/** If a part of the interface fails, the work is stored and the way back is one click. */
export class SafetyNet extends Component<{ children: ReactNode; message: (key: 'crash.title' | 'crash.body' | 'crash.reload') => string }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.error('The interface failed', error);
    void flushSave();
  }
  override render() {
    const { children, message } = this.props;
    if (!this.state.failed) return children;
    return (
      <main className="crash" role="alert">
        <h1>{message('crash.title')}</h1>
        <p>{message('crash.body')}</p>
        <button type="button" className="btn btn-primary" onClick={() => void flushSave().then(() => location.reload())}>
          {message('crash.reload')}
        </button>
      </main>
    );
  }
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
          <button type="button" className="btn" onClick={chooseManuscript}>
            <Icon name="import" />
            {t('start.manuscript')}
          </button>
          <button type="button" className="btn" onClick={() => void pickAndOpen('open')}>
            <Icon name="open" />
            {t('start.openFile')}
          </button>
          <button type="button" className="btn" onClick={() => void openDesigner()}>
            <Icon name="guides" />
            {t('designer.open')}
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
      if (file) void (file.name.toLowerCase().endsWith('.psgmst') ? openMasterFile(file) : openDropped(file));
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
