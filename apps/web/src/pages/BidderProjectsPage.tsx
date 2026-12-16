import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { formatCurrencyCents } from '@solve/shared';
import { StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../lib/api';

interface BidderProjectItem {
  projectId: string;
  title: string;
  rewardAmountCents: number;
  currency: string;
  projectStatus: string;
  bidId: string;
  bidStatus: string;
  tipAmountCents: number;
  wonAward: boolean;
  isFullyAccepted: boolean;
  bidSubmittedAt: string;
}

interface BidderStats {
  projectsParticipated: number;
  projectsWon: number;
  totalPrizeWonCents: number;
  disputesCount: number;
}

export function BidderProjectsPage() {
  const [items, setItems] = useState<BidderProjectItem[]>([]);
  const [stats, setStats] = useState<BidderStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiRequest<{ projects: BidderProjectItem[] }>('/projects/mine/bidder'),
      apiRequest<{ bidderStats: BidderStats }>('/auth/profile/summary'),
    ])
      .then(([projRes, sumRes]) => {
        setItems(projRes.projects);
        setStats(sumRes.bidderStats);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Bidder Projects</h1>
        <p className="text-sm text-ink-secondary">
          All projects you have participated in. Won awards are marked with a Trophy.
        </p>
      </div>

      {stats && (
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="card p-4">
            <div className="text-xs text-ink-muted">Projects Participated</div>
            <div className="mt-1 font-mono text-2xl font-bold text-ink">{stats.projectsParticipated}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-ink-muted">Projects Won</div>
            <div className="mt-1 font-mono text-2xl font-bold text-amber-700">{stats.projectsWon}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-ink-muted">Total Prize Won</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-700">
              {formatCurrencyCents(stats.totalPrizeWonCents)}
            </div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-ink-muted">Disputes</div>
            <div className="mt-1 font-mono text-2xl font-bold text-rose-700">{stats.disputesCount}</div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card p-8 text-center text-sm text-ink-muted">Loading participated projects...</div>
      ) : items.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <p className="text-sm text-ink-secondary">You have not submitted any bids yet.</p>
          <Link to="/" className="btn-primary">
            Explore Open CFBs
          </Link>
        </div>
      ) : (
        <div className="card divide-y divide-slate-200">
          {items.map((item) => (
            <div
              key={item.bidId}
              className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  {item.wonAward && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                      title="Won Award"
                    >
                      <Trophy className="h-3.5 w-3.5 text-amber-600" />
                      Award Won
                    </span>
                  )}
                  <StatusBadge status={item.projectStatus} />
                  <Link
                    to={`/projects/${item.projectId}`}
                    className="text-base font-semibold text-ink hover:text-brand-600"
                  >
                    {item.title}
                  </Link>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                  <span className="font-mono text-ink-secondary">
                    CFB Reward: {formatCurrencyCents(item.rewardAmountCents, item.currency)}
                  </span>
                  <span>Bid status: {item.bidStatus}</span>
                  {item.tipAmountCents > 0 && (
                    <span className="text-amber-700 font-medium">
                      Tipped: {formatCurrencyCents(item.tipAmountCents, item.currency)}
                    </span>
                  )}
                </div>
              </div>

              <Link to={`/projects/${item.projectId}`} className="btn-secondary">
                View Project
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
