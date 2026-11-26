import React, { useState, useEffect, useCallback } from 'react';
import RevenueCalculator from './components/RevenueCalculator';
import LegalPages from './components/LegalPages';
import { AppRoute } from './components/SiteFooter';

function normalizeRoute(pathname: string): AppRoute {
  const cleaned = (pathname || '/').replace(/\/+$/, '') || '/';
  if (cleaned === '/terms' || cleaned === '/privacy' || cleaned === '/refund-policy') {
    return cleaned;
  }
  return '/';
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  '/': 'Revenue Intelligence Suite | Automated Financial Audit & Analytics',
  '/terms': 'Terms of Service | Revenue Intelligence Suite',
  '/privacy': 'Privacy Policy | Revenue Intelligence Suite',
  '/refund-policy': 'Refund Policy | Revenue Intelligence Suite',
};

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? normalizeRoute(window.location.pathname) : '/'
  );
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);

  const navigate = useCallback((nextRoute: AppRoute) => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== nextRoute) {
        window.history.pushState({}, '', nextRoute);
      }
      window.scrollTo(0, 0);
    }
    setRoute(nextRoute);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setRoute(normalizeRoute(window.location.pathname));
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = ROUTE_TITLES[route];
    }
  }, [route]);

  return (
    <main className="relative">
      <div className={route === '/' ? 'block' : 'hidden'}>
        <RevenueCalculator
          isDarkMode={isDarkMode}
          onToggleDarkMode={setIsDarkMode}
          onNavigate={navigate}
        />
      </div>
      {route !== '/' && (
        <LegalPages
          route={route}
          onNavigate={navigate}
          isDarkMode={isDarkMode}
          onToggleDarkMode={setIsDarkMode}
        />
      )}
    </main>
  );
}
