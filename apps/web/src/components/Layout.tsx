import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Bell, Briefcase, Coins, Layers, LogOut, Plus, Trophy, User } from 'lucide-react';
import { formatCurrencyCents } from '@solve/shared';
import { useAuth } from '../context/AuthContext';
import { apiRequest, IS_MOCK_API } from '../lib/api';
import { resetMockStore } from '../lib/mockApi';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
}

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotif, setShowNotif] = useState(false);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      return;
    }
    apiRequest<{ notifications: NotificationItem[] }>('/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => {});
  }, [user, location.pathname]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: string) => {
    const res = await apiRequest<{ notifications: NotificationItem[] }>(`/notifications/${id}/read`, {
      method: 'POST',
    });
    setNotifications(res.notifications);
  };

  const navLinkClass = (path: string) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      location.pathname === path
        ? 'bg-brand-50 text-brand-700'
        : 'text-ink-secondary hover:bg-slate-100 hover:text-ink'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-surface-muted">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
                <Layers className="h-4 w-4" />
              </div>
              <span className="text-base font-semibold tracking-tight text-ink">SolveMarket</span>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              <Link to="/" className={navLinkClass('/')}>
                Home
              </Link>
              <Link to="/open-projects" className={navLinkClass('/open-projects')}>
                Open CFBs
              </Link>
              <Link to="/marketplace" className={navLinkClass('/marketplace')}>
                Marketplace
              </Link>
              {user && (
                <>
                  <Link to="/procurer/projects" className={navLinkClass('/procurer/projects')}>
                    <Briefcase className="h-4 w-4" />
                    Procurer Hub
                  </Link>
                  <Link to="/bidder/projects" className={navLinkClass('/bidder/projects')}>
                    <Trophy className="h-4 w-4" />
                    Bidder Hub
                  </Link>
                  <Link to="/balance" className={navLinkClass('/balance')}>
                    <Coins className="h-4 w-4" />
                    Balance ({formatCurrencyCents(user.virtualBalanceCents)})
                  </Link>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <>
                <Link to="/procurer/projects/new" className="btn-primary">
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Post CFB</span>
                </Link>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowNotif((prev) => !prev)}
                    className="relative rounded-lg border border-slate-200 p-2 text-ink-secondary hover:bg-slate-50 hover:text-ink"
                    aria-label="Notifications"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-[10px] font-semibold text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {showNotif && (
                    <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                      <div className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Notifications
                      </div>
                      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                        {notifications.length === 0 ? (
                          <p className="px-3 py-4 text-sm text-ink-muted">No notifications yet.</p>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`px-3 py-2.5 text-sm ${n.isRead ? 'opacity-70' : 'bg-brand-50/40'}`}
                            >
                              <div className="font-medium text-ink">{n.title}</div>
                              <p className="mt-0.5 text-xs text-ink-secondary">{n.body}</p>
                              <div className="mt-1.5 flex items-center justify-between">
                                {n.linkPath ? (
                                  <Link
                                    to={n.linkPath}
                                    onClick={() => {
                                      setShowNotif(false);
                                      void markRead(n.id);
                                    }}
                                    className="text-xs font-medium text-brand-600 hover:underline"
                                  >
                                    View
                                  </Link>
                                ) : (
                                  <span />
                                )}
                                {!n.isRead && (
                                  <button
                                    type="button"
                                    onClick={() => void markRead(n.id)}
                                    className="text-xs text-ink-muted hover:text-ink"
                                  >
                                    Mark read
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-ink hover:bg-slate-50"
                >
                  <User className="h-4 w-4 text-ink-secondary" />
                  <span className="hidden sm:inline">{user.displayName}</span>
                </Link>

                <button
                  type="button"
                  onClick={() => void logout()}
                  className="rounded-lg p-2 text-ink-muted hover:bg-slate-100 hover:text-ink"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <Link to="/auth" className="btn-primary">
                Sign In / Join
              </Link>
            )}
          </div>
        </div>
      </header>

      {IS_MOCK_API && (
        <div className="border-b border-brand-200 bg-brand-50 px-4 py-1.5 text-center text-xs text-brand-800 flex items-center justify-center gap-3">
          <span>
            <strong>Standalone Mock Mode</strong> — running with local in-browser demo data.
          </span>
          <button
            type="button"
            onClick={() => {
              resetMockStore();
              window.location.reload();
            }}
            className="font-semibold underline hover:text-brand-600"
          >
            Reset Mock Data
          </button>
        </div>
      )}

      {user && !user.emailVerified && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900">
          Your email is not verified yet. Please check your inbox or{' '}
          <button
            type="button"
            onClick={() => void apiRequest('/auth/resend-verification', { method: 'POST' })}
            className="font-semibold underline hover:text-amber-700"
          >
            resend verification email
          </button>{' '}
          before posting CFBs, bidding, or cashing out.
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-ink-muted space-y-2">
        <div>
          SolveMarket — Outcome-First Call for Bids · Airwallex Global &amp; China Payouts · 85% Bidder Reward · 48h Auto-Confirm · 5-Day Clearance
        </div>
        <div className="flex items-center justify-center gap-4">
          <Link to="/legal/escrow-policy" className="hover:text-ink hover:underline">
            Escrow &amp; Chargeback Policy
          </Link>
          <Link to="/legal/terms" className="hover:text-ink hover:underline">
            Terms of Service
          </Link>
          <Link to="/legal/privacy" className="hover:text-ink hover:underline">
            Privacy Policy
          </Link>
        </div>
      </footer>
    </div>
  );
}
