import { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppLayout } from './components/layout';
import { useSettingsStore } from './stores';
import {
  DashboardPage,
  CpuPage,
  GpuPage,
  StoragePage,
  CoolingPage,
  ChartsPage,
  AlertsPage,
  SettingsPage,
} from './pages';
import DiagnosticsPage from './pages/DiagnosticsPage';

function App() {
  useEffect(() => {
    const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
    if (isTauri) {
      const { startWithWindows, minimizeToTray } = useSettingsStore.getState();
      import('@tauri-apps/api/core').then(({ invoke }) => {
        invoke('set_autostart', { enable: startWithWindows }).catch(console.error);
        invoke('set_minimize_to_tray', { enable: minimizeToTray }).catch(console.error);
      });
    }
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/cpu" element={<CpuPage />} />
          <Route path="/gpu" element={<GpuPage />} />
          <Route path="/storage" element={<StoragePage />} />
          <Route path="/cooling" element={<CoolingPage />} />
          <Route path="/charts" element={<ChartsPage />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/diagnostics" element={<DiagnosticsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
