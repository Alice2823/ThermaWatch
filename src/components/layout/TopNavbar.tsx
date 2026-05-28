import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Map route paths to page titles */
const pageTitles: Record<string, string> = {
  '/': 'Dashboard',
  '/cpu': 'CPU Monitoring',
  '/gpu': 'GPU Monitoring',
  '/storage': 'Storage Monitoring',
  '/cooling': 'Cooling',
  '/charts': 'Charts',
  '/alerts': 'Alerts',
  '/settings': 'Settings',
  '/diagnostics': 'Diagnostics',
};

/** Connection status indicator */
const ConnectionDot: React.FC = () => (
  <div className="flex items-center gap-2">
    <span className="relative flex h-2.5 w-2.5">
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-safe opacity-75" />
      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-accent-safe" />
    </span>
    <span className="text-xs text-white/50">Connected</span>
  </div>
);

/** Live clock component */
const Clock: React.FC = () => {
  const [time, setTime] = useState(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      setTime(new Date());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const formatted = time.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <span className="font-mono text-sm text-white/60">{formatted}</span>
  );
};

/** Top navigation bar with page title, connection status, and clock */
const TopNavbar: React.FC = () => {
  const location = useLocation();

  const currentTitle = pageTitles[location.pathname] ?? 'ThermaWatch';

  return (
    <header
      className="
        sticky top-0 z-30
        flex items-center justify-between
        h-14 px-6
        bg-glass-bg backdrop-blur-[10px]
        border-b border-glass-border
        shadow-[0_1px_12px_rgba(0,212,255,0.05)]
      "
    >
      {/* Left: Page title (with left padding on mobile for hamburger) */}
      <h1 className="text-lg font-semibold text-white/90 pl-12 md:pl-0">
        {currentTitle}
      </h1>

      {/* Right: Status indicators */}
      <div className="flex items-center gap-4">
        <ConnectionDot />
        <Clock />
      </div>
    </header>
  );
};

export default React.memo(TopNavbar);
