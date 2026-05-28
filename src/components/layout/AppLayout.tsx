import React, { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopNavbar from './TopNavbar';
import { useSettingsStore } from '../../stores';

const themeColors = {
  dark: {
    '--bg-primary': '#0a0e1a',
    '--bg-secondary': '#1a1f36',
    '--accent-primary': '#00d4ff',
    '--accent-safe': '#00ff88',
    '--accent-warning': '#ffaa00',
    '--accent-critical': '#ff3366',
  },
  midnight: {
    '--bg-primary': '#030712',
    '--bg-secondary': '#111827',
    '--accent-primary': '#8b5cf6', // Violet
    '--accent-safe': '#10b981', // Emerald
    '--accent-warning': '#f59e0b', // Amber
    '--accent-critical': '#ef4444', // Red
  },
  cyberpunk: {
    '--bg-primary': '#1a0b2e',
    '--bg-secondary': '#0f051d',
    '--accent-primary': '#ff007f', // Neon pink
    '--accent-safe': '#00ffff', // Cyan
    '--accent-warning': '#ffff00', // Neon yellow
    '--accent-critical': '#ff3300', // Neon red
  },
};

/**
 * Root layout shell for ThermaWatch.
 * Uses flexbox for a two-column layout:
 * - Fixed-width sidebar (64px) on the left with glassmorphism
 * - Scrollable content area filling the remaining width
 * - Top navbar above the content area
 * - Dark theme background gradient applied via global CSS
 */
const AppLayout: React.FC = () => {
  const theme = useSettingsStore((s) => s.theme);

  useEffect(() => {
    const colors = themeColors[theme] || themeColors.dark;
    const root = document.documentElement;
    for (const [key, val] of Object.entries(colors)) {
      root.style.setProperty(key, val);
    }
  }, [theme]);

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      {/* Sidebar navigation */}
      <Sidebar />

      {/* Main content area */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Top navigation bar */}
        <TopNavbar />

        {/* Scrollable content */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AppLayout;

