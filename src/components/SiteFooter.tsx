import React from 'react';

export type AppRoute = '/' | '/terms' | '/privacy' | '/refund-policy';

interface SiteFooterProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  isDarkMode?: boolean;
}

export default function SiteFooter({ currentRoute, onNavigate, isDarkMode = false }: SiteFooterProps) {
  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, route: AppRoute) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(route);
  };

  const linkClass = (route: AppRoute) => {
    const active = currentRoute === route;
    if (isDarkMode) {
      return `text-xs font-semibold transition-colors ${
        active ? 'text-indigo-400 underline underline-offset-4' : 'text-slate-400 hover:text-white'
      }`;
    }
    return `text-xs font-semibold transition-colors ${
      active ? 'text-indigo-600 underline underline-offset-4' : 'text-slate-600 hover:text-[#001F3F]'
    }`;
  };

  return (
    <footer
      className={`py-8 border-t transition-colors ${
        isDarkMode
          ? 'bg-[#050B14]/90 border-slate-800 text-slate-400'
          : 'bg-slate-100 border-slate-200 text-slate-600'
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="text-center sm:text-left space-y-1">
          <p className={`text-xs font-bold tracking-wide ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
            Revenue Intelligence Suite • Operated by THE LIGHT STRATEGY FORGE LTD
          </p>
          <p className="text-[11px] opacity-80">
            Support &amp; Billing:{' '}
            <a
              href="mailto:thelightstrategyforge@gmail.com"
              className="underline underline-offset-2 hover:text-indigo-500"
            >
              thelightstrategyforge@gmail.com
            </a>{' '}
            • © {new Date().getFullYear()} THE LIGHT STRATEGY FORGE LTD
          </p>
        </div>

        <nav aria-label="Legal Navigation" className="flex flex-wrap items-center justify-center gap-5">
          <a
            href="/terms"
            onClick={(e) => handleLinkClick(e, '/terms')}
            className={linkClass('/terms')}
          >
            Terms of Service
          </a>
          <a
            href="/privacy"
            onClick={(e) => handleLinkClick(e, '/privacy')}
            className={linkClass('/privacy')}
          >
            Privacy Policy
          </a>
          <a
            href="/refund-policy"
            onClick={(e) => handleLinkClick(e, '/refund-policy')}
            className={linkClass('/refund-policy')}
          >
            Refund Policy
          </a>
        </nav>
      </div>
    </footer>
  );
}
