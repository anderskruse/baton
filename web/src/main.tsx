import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DataSource } from '@shared/datasource';
import { createSource, loadConfig } from './data/source';
import { ProjectsProvider, ShellContext, SourceProvider, ToastProvider } from './lib/app';
import { useRoute } from './lib/router';
import { Overview } from './pages/Overview';
import { ProjectPage } from './pages/Project';
import { Spinner } from './components/ui';
import { Sidebar } from './components/Sidebar';
import { CommandPalette } from './components/CommandPalette';
import './styles.css';

function Shell() {
  const route = useRoute();
  const [palette, setPalette] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  useEffect(() => {
    document.title = route.page === 'project' ? `${route.id} · varvar` : 'varvar';
  }, [route]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((o) => !o);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const shell = useMemo(() => ({ openPalette: () => setPalette(true), toggleSidebar: () => setSidebar((o) => !o) }), []);
  return (
    <ShellContext.Provider value={shell}>
      <div className={`app ${sidebar ? 'sidebar-open' : ''}`}>
        <Sidebar route={route} onSearch={() => setPalette(true)} onNavigate={() => setSidebar(false)} />
        <div className="sidebar-scrim" onClick={() => setSidebar(false)} aria-hidden />
        <main className="main">
          {route.page === 'overview' ? (
            <Overview />
          ) : (
            <ProjectPage key={route.id} id={route.id} tab={route.tab} item={route.item} />
          )}
        </main>
        <CommandPalette open={palette} onClose={() => setPalette(false)} route={route} />
      </div>
    </ShellContext.Provider>
  );
}

function Root() {
  const [source, setSource] = useState<DataSource | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    loadConfig()
      .then(createSource)
      .then(setSource)
      .catch((e: Error) => setError(e.message));
  }, []);
  if (error) {
    return (
      <div className="page">
        <div className="alert alert-error">{error}</div>
      </div>
    );
  }
  if (!source) return <Spinner />;
  return (
    <SourceProvider source={source}>
      <ToastProvider>
        <ProjectsProvider>
          <Shell />
        </ProjectsProvider>
      </ToastProvider>
    </SourceProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
