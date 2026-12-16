import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Code2, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { formatCurrencyCents } from '@solve/shared';
import { StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../lib/api';

interface MarketplaceProject {
  id: string;
  title: string;
  description: string;
  rewardAmountCents: number;
  currency: string;
  status: string;
  visibility: string;
  projectClass: string;
  classEmoji: string;
  classLabel: string;
  hasEvalScript: boolean;
  publishedAt: string | null;
  bidCount: number;
}

export function MarketplacePage() {
  const [projects, setProjects] = useState<MarketplaceProject[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const loadProjects = async (q: string) => {
    setLoading(true);
    try {
      const qs = q ? `?q=${encodeURIComponent(q)}` : '';
      const res = await apiRequest<{ projects: MarketplaceProject[] }>(`/projects${qs}`);
      setProjects(res.projects);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProjects('');
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void loadProjects(query);
  };

  return (
    <div className="space-y-8">
      <section className="card overflow-hidden bg-gradient-to-br from-white via-white to-brand-50/60 p-8 sm:p-10">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700">
            <Sparkles className="h-3.5 w-3.5" />
            Outcome-First Call for Bids (CFB)
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Evaluate live solutions, not promises.
          </h1>
          <p className="text-base leading-relaxed text-ink-secondary">
            Procurers publish complete, self-contained work packages. Bidders build and submit live demos
            or visual previews anonymously. Pick the working solution you want, pay into escrow, and receive
            verified source delivery.
          </p>
          <div className="flex flex-wrap items-center gap-6 pt-2 text-xs font-medium text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Blind Bidding (Bidder-XXXX)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Code2 className="h-4 w-4 text-brand-600" />
              85% Direct Reward to Bidders
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-semibold text-ink">Open Calls for Bid</h2>
          <form onSubmit={handleSearch} className="flex w-full gap-2 sm:w-96">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search projects..."
                className="input-field pl-9"
              />
            </div>
            <button type="submit" className="btn-secondary">
              Search
            </button>
          </form>
        </div>

        {loading ? (
          <div className="card p-10 text-center text-sm text-ink-muted">Loading open projects...</div>
        ) : projects.length === 0 ? (
          <div className="card p-10 text-center space-y-3">
            <p className="text-sm text-ink-secondary">No open projects match your query yet.</p>
            <Link to="/procurer/projects/new" className="btn-primary">
              Post the first Call for Bid
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <Link
                key={p.id}
                to={`/projects/${p.id}`}
                className="card group flex flex-col justify-between p-5 transition-all hover:border-brand-300 hover:shadow-md"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={p.status} />
                      <span title={p.classLabel} className="text-base leading-none">
                        {p.classEmoji}
                      </span>
                    </div>
                    <span className="font-mono text-sm font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5">
                      {formatCurrencyCents(p.rewardAmountCents, p.currency)}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-ink group-hover:text-brand-700 line-clamp-2">
                    {p.title}
                  </h3>
                  <p className="text-sm text-ink-secondary line-clamp-3">{p.description}</p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-ink-muted">
                  <div className="flex items-center gap-2">
                    <span>{p.bidCount} {p.bidCount === 1 ? 'bid' : 'bids'}</span>
                    {p.hasEvalScript && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-ink-secondary">
                        Auto-Eval
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 font-medium text-brand-600">
                    Inspect <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
