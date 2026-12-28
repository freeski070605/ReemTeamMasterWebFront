import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { Button } from '../ui/Button';
import NavbarBalance from '../wallet/NavbarBalance';
import InstallPromptBanner from '../pwa/InstallPromptBanner';
import { hasAdminTabAccess } from '../../types/roles';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout, isAuthenticated } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const safeAreaInsetStyle = useMemo(
    () => ({
      paddingLeft: "var(--safe-area-left)",
      paddingRight: "var(--safe-area-right)",
      paddingBottom: "var(--safe-area-bottom)",
    }),
    []
  );
  const safeAreaTopStyle = useMemo(
    () => ({
      paddingTop: "var(--safe-area-top)",
    }),
    []
  );
  const logoSrc = '/assets/logo-nav.webp';
  const isGameRoute = location.pathname.startsWith('/game/');
  const vipStatus = user?.vipStatus?.toUpperCase();
  const showVipBadge = !!user?.isVip || vipStatus === 'PENDING';
  const vipBadgeLabel = vipStatus === 'PENDING' && !user?.isVip ? 'VIP Pending' : 'VIP';

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuToggle.current?.focus();
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  const navLinks = useMemo(
    () => {
      const links = [
        { to: '/', label: 'Play' },
        { to: '/tables', label: 'Browse Cribs' },
        { to: '/contests', label: 'Cash Crown Tournaments' },
        { to: '/how-to-play', label: 'How to Play' },
        { to: '/account', label: 'Account' },
      ];
      if (user?.role && hasAdminTabAccess(user.role)) {
        links.push({ to: '/admin', label: 'Admin' });
        links.push({ to: '/admin/events', label: 'Event Admin' });
      }
      return links;
    },
    [user?.role]
  );

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/login');
  };

  if (isGameRoute) {
    return <div className="min-h-screen bg-[#0f0f10] text-gray-100">{children}</div>;
  }

  return (
    <div className="rt-site-shell relative flex min-h-screen flex-col text-gray-100" style={safeAreaInsetStyle}>
      <a className="rt-skip" href="#main">Skip to content</a>
      <header className="rt-site-header sticky top-0 z-50" style={safeAreaTopStyle}>
        <div className="rt-site-header-row mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-x-5 px-4 sm:px-6">
          <div className="contents">
            <Link to="/" className="rt-site-brand flex shrink-0 items-center gap-3">
              <img src={logoSrc} alt="ReemTeam logo" className="h-12 w-12 object-contain" />
              <span className="rt-site-wordmark text-2xl font-semibold tracking-wide rt-page-title">
                ReemTeam
              </span>
            </Link>

            {isAuthenticated && (
              <nav aria-label="Main navigation" className="rt-site-nav order-last hidden w-full flex-wrap items-center gap-1 lg:flex">
                {navLinks.map((link) => {
                  const active = location.pathname === link.to;
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      aria-current={location.pathname === link.to ? 'page' : undefined}
                      className={`rt-nav-link ${
                        active
                          ? 'rt-nav-active'
                          : ''
                      }`}
                    >
                      {link.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="hidden min-w-0 items-center gap-4 lg:flex">
            {isAuthenticated ? (
              <>
                <NavbarBalance />
                <div className="min-w-0 text-right">
                  <div className="text-[10px] uppercase tracking-[0.16em] text-white/45">Active Profile</div>
                  <div className="text-sm font-medium text-white/90 break-all">{user?.username}</div>
                  {showVipBadge && (
                    <span className="mt-1 inline-flex items-center rounded-full border border-amber-300/40 bg-amber-300/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] text-amber-200">
                      {vipBadgeLabel}
                    </span>
                  )}
                </div>
                <Button variant="secondary" size="sm" onClick={handleLogout}>
                  Logout
                </Button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Login
                  </Button>
                </Link>
                <Link to="/register">
                  <Button variant="primary" size="sm">
                    Sign Up
                  </Button>
                </Link>
              </div>
            )}
          </div>

          <button
            type="button"
            ref={menuToggle}
            className="rt-site-menu-toggle lg:hidden"
            aria-expanded={menuOpen} aria-controls="rt-mobile-menu"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? 'Close' : 'Menu'}
          </button>
        </div>

        <nav id="rt-mobile-menu" aria-label="Mobile navigation" hidden={!menuOpen} className="rt-site-mobile-menu lg:hidden px-4 py-4">
          {menuOpen && (
            isAuthenticated ? (
              <div className="space-y-2">
                <div className="rt-glass rounded-xl px-4 py-3">
                  <div className="text-[10px] uppercase tracking-[0.16em] text-white/45">Active Profile</div>
                  <div className="mt-1 text-sm font-medium text-white/90 break-all">{user?.username}</div>
                </div>
                {showVipBadge && (
                  <div className="rounded-xl border border-amber-300/35 bg-amber-300/10 px-3 py-2 text-center text-[11px] uppercase tracking-[0.18em] text-amber-200">
                    {vipBadgeLabel}
                  </div>
                )}
                {navLinks.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    aria-current={location.pathname === link.to ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`rt-nav-link block ${
                      location.pathname === link.to
                        ? 'rt-nav-active'
                        : ''
                    }`}
                  >
                    {link.label}
                  </Link>
                ))}
                <div className="pt-2">
                  <NavbarBalance />
                </div>
                <Button variant="secondary" size="sm" className="w-full" onClick={handleLogout}>
                  Logout
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link to="/login" onClick={() => setMenuOpen(false)} className="rt-nav-link flex items-center justify-center">
                  Login
                </Link>
                <Link to="/register" onClick={() => setMenuOpen(false)} className="rt-nav-link flex items-center justify-center border-amber-300/35 bg-amber-300/10 text-amber-200">
                  Sign Up
                </Link>
              </div>
            )
          )}
        </nav>
      </header>

      <main id="main" tabIndex={-1} className="rt-site-main mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      <InstallPromptBanner />

      <footer className="rt-site-footer mt-8 py-8 text-center text-sm text-white/60">
        <div className="mx-auto max-w-7xl px-4">
          <div className="mb-3 flex flex-wrap items-center justify-center gap-4 text-white/60">
            <Link to="/privacy" className="hover:text-amber-200 transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-amber-200 transition-colors">
              Terms of Service
            </Link>
            <Link to="/data-deletion" className="hover:text-amber-200 transition-colors">
              User Data Deletion
            </Link>
            <Link to="/how-to-play" className="hover:text-amber-200 transition-colors">
              How to Play
            </Link>
          </div>
          <div>&copy; 2020 DFB Solutions. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
};
