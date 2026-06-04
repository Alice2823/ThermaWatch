import React, { useState, useCallback } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

/** Navigation item definition */
interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
}

const navItems: NavItem[] = [
  {
    path: '/',
    label: 'Dashboard',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="2" y="2" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="11" y="2" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="2" y="11" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="11" y="11" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    path: '/cpu',
    label: 'CPU',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="4" y="4" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
        <rect x="7" y="7" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.2" />
        <line x1="8" y1="2" x2="8" y2="4" stroke="currentColor" strokeWidth="1.2" />
        <line x1="12" y1="2" x2="12" y2="4" stroke="currentColor" strokeWidth="1.2" />
        <line x1="8" y1="16" x2="8" y2="18" stroke="currentColor" strokeWidth="1.2" />
        <line x1="12" y1="16" x2="12" y2="18" stroke="currentColor" strokeWidth="1.2" />
        <line x1="2" y1="8" x2="4" y2="8" stroke="currentColor" strokeWidth="1.2" />
        <line x1="2" y1="12" x2="4" y2="12" stroke="currentColor" strokeWidth="1.2" />
        <line x1="16" y1="8" x2="18" y2="8" stroke="currentColor" strokeWidth="1.2" />
        <line x1="16" y1="12" x2="18" y2="12" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    path: '/gpu',
    label: 'GPU',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="3" y="5" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="7" cy="10" r="2" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="13" cy="10" r="2" stroke="currentColor" strokeWidth="1.2" />
        <line x1="3" y1="8" x2="1" y2="8" stroke="currentColor" strokeWidth="1.2" />
        <line x1="3" y1="12" x2="1" y2="12" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    path: '/storage',
    label: 'Storage',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="3" y="3" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="10" cy="10" r="3" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="10" cy="10" r="1" fill="currentColor" />
        <line x1="15" y1="5" x2="13" y2="7" stroke="currentColor" strokeWidth="1" />
      </svg>
    ),
  },
  {
    path: '/cooling',
    label: 'Cooling',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="10" cy="10" r="3" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 2v3M10 15v3M2 10h3M15 10h3M4.5 4.5l2 2M13.5 13.5l2 2M4.5 15.5l2-2M13.5 6.5l2-2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    path: '/charts',
    label: 'Charts',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
        <polyline points="2,16 6,10 10,12 14,6 18,8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <line x1="2" y1="18" x2="18" y2="18" stroke="currentColor" strokeWidth="1.2" />
        <line x1="2" y1="2" x2="2" y2="18" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    path: '/alerts',
    label: 'Alerts',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M10 2L3 17h14L10 2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="10" y1="8" x2="10" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="10" cy="14.5" r="0.75" fill="currentColor" />
      </svg>
    ),
  },
  {
    path: '/diagnostics',
    label: 'Diagnostics',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" xmlns="http://www.w3.org/2000/svg">
        <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
      </svg>
    ),
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

/** Logo icon for ThermaWatch */
const ThermaWatchLogo: React.FC = () => (
  <img
    src="/logo.png"
    alt="ThermaWatch Logo"
    className="w-10 h-10 object-contain rounded-full shadow-[0_0_12px_rgba(0,212,255,0.2)] border border-white/10"
  />
);

/** Sidebar component with navigation, glassmorphism, and mobile collapse */
const Sidebar: React.FC = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const toggleMobile = useCallback(() => {
    setMobileOpen((prev) => !prev);
  }, []);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
  }, []);

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        onClick={toggleMobile}
        className="fixed top-4 left-4 z-50 md:hidden flex items-center justify-center w-10 h-10 rounded-lg bg-glass-bg backdrop-blur-[10px] border border-glass-border text-white/80 hover:text-accent-primary transition-colors"
        aria-label="Toggle navigation"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
          <line x1="3" y1="5" x2="17" y2="5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="3" y1="10" x2="17" y2="10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="3" y1="15" x2="17" y2="15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>

      {/* Mobile overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 bg-black/50 md:hidden"
            onClick={closeMobile}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <AnimatePresence>
        {/* On desktop: always visible. On mobile: controlled by mobileOpen */}
        <motion.aside
          initial={false}
          animate={{
            x: 0,
          }}
          className={`
            fixed top-0 left-0 z-50 h-full w-sidebar
            flex flex-col items-center py-6 gap-2
            bg-glass-bg backdrop-blur-[10px]
            border-r border-glass-border
            shadow-glass
            transition-transform duration-300 ease-in-out
            ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
            md:translate-x-0 md:relative md:z-auto
          `}
        >
          {/* Logo */}
          <div className="mb-6 flex items-center justify-center">
            <ThermaWatchLogo />
          </div>

          {/* Navigation items */}
          <nav className="flex flex-col items-center gap-1 flex-1 w-full px-2">
            {navItems.map((item) => {
              const isActive =
                item.path === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.path);

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={closeMobile}
                  className="w-full flex items-center justify-center"
                  aria-label={item.label}
                >
                  <motion.div
                    whileHover={{ scale: 1.15 }}
                    whileTap={{ scale: 0.95 }}
                    className={`
                      relative flex items-center justify-center
                      w-10 h-10 rounded-xl
                      transition-colors duration-200
                      ${
                        isActive
                          ? 'text-accent-primary bg-accent-primary/10'
                          : 'text-white/50 hover:text-accent-primary hover:bg-white/5'
                      }
                    `}
                  >
                    {item.icon}

                    {/* Active indicator glow */}
                    {isActive && (
                      <motion.div
                        layoutId="sidebar-active-indicator"
                        className="absolute inset-0 rounded-xl border border-accent-primary/30 shadow-[0_0_12px_rgba(0,212,255,0.3)]"
                        transition={{ type: 'spring', stiffness: 350, damping: 30 }}
                      />
                    )}

                    {/* Tooltip on hover (desktop only) */}
                    <span className="absolute left-full ml-3 px-2 py-1 rounded-md bg-bg-secondary text-xs text-white/80 whitespace-nowrap opacity-0 pointer-events-none group-hover:opacity-100 hidden md:group-hover:block">
                      {item.label}
                    </span>
                  </motion.div>
                </NavLink>
              );
            })}
          </nav>
        </motion.aside>
      </AnimatePresence>
    </>
  );
};

export default React.memo(Sidebar);
