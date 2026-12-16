import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Globe, Lock, Search } from 'lucide-react';
import {
  formatCurrencyCents,
  PROJECT_CLASS_EMOJI,
  PROJECT_CLASS_THRESHOLDS,
  PROJECT_VISIBILITIES,
  SKILL_CATEGORIES,
} from '@solve/shared';
import { apiRequest } from '../lib/api';

interface OpenProjectRow {
  id: string;
  title: string;
  rewardAmountCents: number;
  currency: string;
  visibility: string;
  category: string;
  projectClass: string;
  classEmoji: string;
  classLabel: string;
  bidCount: number;
  publishedAt: string | null;
}

export function OpenProjectsPage() {
  const [projects, setProjects] = useState<OpenProjectRow[]>([]);
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const load = async (q: string, pClass: string, cat: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (pClass !== 'all') params.set('projectClass', pClass);
      if (cat !== 'all') params.set('category', cat);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiRequest<{ projects: OpenProjectRow[] }>(`/projects${qs}`);
      setProjects(res.projects);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load('', classFilter, categoryFilter);
  }, [classFilter, categoryFilter]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void load(query, classFilter, categoryFilter);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">Browse Open Projects</h1>
          <p className="text-sm text-ink-secondary">
            Explore open Calls for Bid by reward class, price, and current tender count.
          </p>
        </div>
        <form onSubmit={handleSearch} className="flex w-full gap-2 sm:w-80">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by title..."
              className="input-field pl-9"
            />
          </div>
          <button type="submit" className="btn-secondary">
            Filter
          </button>
        </form>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setClassFilter('all')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
            classFilter === 'all'
              ? 'bg-brand-600 text-white'
              : 'bg-white border border-slate-200 text-ink-secondary hover:bg-slate-50'
          }`}
        >
          All Classes
        </button>
        {PROJECT_CLASS_THRESHOLDS.map((tier) => (
          <button
            key={tier.projectClass}
            type="button"
            onClick={() => setClassFilter(tier.projectClass)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              classFilter === tier.projectClass
                ? 'bg-brand-600 text-white'
                : 'bg-white border border-slate-200 text-ink-secondary hover:bg-slate-50'
            }`}
          >
            <span>{PROJECT_CLASS_EMOJI[tier.projectClass]}</span>
            <span>{tier.label}</span>
          </button>
        ))}

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="input-field w-auto text-xs py-1.5"
        >
          <option value="all">All Categories</option>
          {SKILL_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="card p-8 text-center text-sm text-ink-muted">Loading open projects...</div>
      ) : projects.length === 0 ? (
        <div className="card p-10 text-center text-sm text-ink-secondary">
          No open projects found matching your filters.
        </div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="px-5 py-3.5">Class</th>
                <th className="px-5 py-3.5">Project Title</th>
                <th className="px-5 py-3.5">Price</th>
                <th className="px-5 py-3.5">Tenders (Deliverables)</th>
                <th className="px-5 py-3.5">Visibility</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4 whitespace-nowrap">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium"
                      title={p.classLabel}
                    >
                      <span className="text-base">{p.classEmoji}</span>
                      <span className="text-ink-secondary">{p.projectClass}</span>
                    </span>
                  </td>
                  <td className="px-5 py-4 font-medium text-ink">
                    <Link to={`/projects/${p.id}`} className="hover:text-brand-600 hover:underline">
                      {p.title}
                    </Link>
                    <div className="mt-1">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                        {p.category}
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-4 font-mono font-semibold text-emerald-700 whitespace-nowrap">
                    {formatCurrencyCents(p.rewardAmountCents, p.currency)}
                  </td>
                  <td className="px-5 py-4 font-mono text-ink-secondary">
                    {p.bidCount}
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    {p.visibility === PROJECT_VISIBILITIES.PUBLIC ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <Globe className="h-3.5 w-3.5" /> Public
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
                        <Lock className="h-3.5 w-3.5" /> Members
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4 text-right whitespace-nowrap">
                    <Link
                      to={`/projects/${p.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
                    >
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
