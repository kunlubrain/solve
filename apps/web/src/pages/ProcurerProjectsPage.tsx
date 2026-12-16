import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { formatCurrencyCents, PROJECT_STATUSES } from '@solve/shared';
import { StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../lib/api';

interface ProcurerProject {
  id: string;
  title: string;
  status: string;
  rewardAmountCents: number;
  currency: string;
  bidCount: number;
  updatedAt: string;
}

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: PROJECT_STATUSES.DRAFT, label: 'Draft' },
  { key: PROJECT_STATUSES.OPEN, label: 'Open' },
  { key: PROJECT_STATUSES.PENDING_DELIVERY, label: 'Awaiting Delivery' },
  { key: PROJECT_STATUSES.DELIVERED, label: 'Delivered' },
  { key: PROJECT_STATUSES.ACCEPTED, label: 'Accepted' },
  { key: PROJECT_STATUSES.DISPUTE, label: 'Dispute' },
  { key: PROJECT_STATUSES.TERMINATED, label: 'Terminated' },
  { key: PROJECT_STATUSES.CLOSED_NO_WINNER, label: 'Closed' },
  { key: PROJECT_STATUSES.REFUNDED, label: 'Refunded' },
];

export function ProcurerProjectsPage() {
  const [projects, setProjects] = useState<ProcurerProject[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (filter: string) => {
    setLoading(true);
    try {
      const qs = filter !== 'all' ? `?status=${encodeURIComponent(filter)}` : '';
      const res = await apiRequest<{ projects: ProcurerProject[] }>(`/projects/mine/procurer${qs}`);
      setProjects(res.projects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(statusFilter);
  }, [statusFilter]);

  const handleDelete = async (id: string) => {
    if (!window.confirm('Permanently delete this project from the database? This cannot be undone.')) {
      return;
    }
    try {
      await apiRequest(`/projects/${id}`, { method: 'DELETE' });
      await load(statusFilter);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">Procurer Projects Overview</h1>
          <p className="text-sm text-ink-secondary">
            Manage your Calls for Bid (Draft, Open, Delivery, Disputes, and Terminated).
          </p>
        </div>
        <Link to="/procurer/projects/new" className="btn-primary">
          <Plus className="h-4 w-4" />
          New CFB Project
        </Link>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              statusFilter === tab.key
                ? 'bg-brand-600 text-white'
                : 'bg-white border border-slate-200 text-ink-secondary hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card p-8 text-center text-sm text-ink-muted">Loading your projects...</div>
      ) : projects.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <p className="text-sm text-ink-secondary">No projects in this status.</p>
          <Link to="/procurer/projects/new" className="btn-primary">
            Create a Draft CFB
          </Link>
        </div>
      ) : (
        <div className="card divide-y divide-slate-200">
          {projects.map((p) => (
            <div
              key={p.id}
              className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusBadge status={p.status} />
                  <Link
                    to={`/projects/${p.id}`}
                    className="text-base font-semibold text-ink hover:text-brand-600"
                  >
                    {p.title}
                  </Link>
                </div>
                <div className="flex items-center gap-4 text-xs text-ink-muted">
                  <span className="font-mono font-medium text-ink-secondary">
                    Reward: {formatCurrencyCents(p.rewardAmountCents, p.currency)}
                  </span>
                  <span>{p.bidCount} bids</span>
                  <span>Updated {new Date(p.updatedAt).toLocaleDateString()}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {p.status === PROJECT_STATUSES.DRAFT && (
                  <Link to={`/procurer/projects/${p.id}/edit`} className="btn-secondary">
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Draft
                  </Link>
                )}
                <Link to={`/projects/${p.id}`} className="btn-secondary">
                  Open Page
                </Link>
                {(p.status === PROJECT_STATUSES.DRAFT ||
                  p.status === PROJECT_STATUSES.OPEN ||
                  p.status === PROJECT_STATUSES.TERMINATED ||
                  p.status === PROJECT_STATUSES.CLOSED_NO_WINNER) && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(p.id)}
                    className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                    title="Delete permanently"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
