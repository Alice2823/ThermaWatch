import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppLayout } from './components/layout';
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
