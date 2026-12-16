import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Globe,
  Layers,
  Lock,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  formatCurrencyCents,
  PROJECT_CLASS_EMOJI,
  PROJECT_CLASS_THRESHOLDS,
} from '@solve/shared';
import { apiRequest } from '../lib/api';

interface FeaturedProject {
  id: string;
  title: string;
  rewardAmountCents: number;
  currency: string;
  classEmoji: string;
  classLabel: string;
  bidCount: number;
}

export function LandingPage() {
  const [featured, setFeatured] = useState<FeaturedProject[]>([]);

  useEffect(() => {
    apiRequest<{ projects: FeaturedProject[] }>('/projects')
      .then((res) => setFeatured(res.projects.slice(0, 3)))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-16">
      {/* Hero */}
      <section className="card overflow-hidden bg-gradient-to-br from-white via-white to-brand-50/70 p-8 sm:p-14">
        <div className="mx-auto max-w-4xl text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-xs font-medium text-brand-700">
            <Sparkles className="h-3.5 w-3.5" />
            Outcome-First Call for Bids · Projects &gt;$1,000 USD
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">
            Buy working deliverables, not promises.
          </h1>
          <p className="mx-auto max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg">
            Procurers publish self-contained Calls for Bid (CFB). Verified engineers and teams submit
            live demos anonymously. Pick the best working solution, fund escrow via Airwallex, and
            receive verified `.zip` source delivery.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link to="/open-projects" className="btn-primary px-6 py-3 text-base">
              Browse Open CFBs
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/procurer/projects/new" className="btn-secondary px-6 py-3 text-base">
              Post a CFB (&gt;$1,000)
            </Link>
          </div>
        </div>
      </section>

      {/* Value Pillars */}
      <section className="grid gap-6 md:grid-cols-3">
        <div className="card p-6 space-y-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-semibold text-ink">Blind Merit Bidding</h2>
          <p className="text-sm text-ink-secondary">
            Bidders appear as anonymized <span className="font-mono">Bidder-XXXX</span> hashes in
            both submissions and Q&amp;A threads, ensuring fair evaluation on working demos alone.
          </p>
        </div>

        <div className="card p-6 space-y-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Clock className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-semibold text-ink">48h Auto-Confirm &amp; 5-Day Clearance</h2>
          <p className="text-sm text-ink-secondary">
            Delivered `.zip` packages auto-confirm after 48 hours if undisputed. Rewards settle with
            a 5-day clearance buffer before Airwallex global &amp; China payouts.
          </p>
        </div>

        <div className="card p-6 space-y-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <Scale className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-semibold text-ink">Independent Tech Expert Arbitration</h2>
          <p className="text-sm text-ink-secondary">
            If a final `.zip` package doesn&apos;t match the live demo, an isolated Tech Expert
            reproduces the result and rules on full refund or settlement.
          </p>
        </div>
      </section>

      {/* Price Classes */}
      <section className="card p-8 space-y-6">
        <div className="text-center space-y-1">
          <h2 className="text-2xl font-bold text-ink">CFB Reward Classes</h2>
          <p className="text-sm text-ink-secondary">
            Every project starts above $1,000 USD and earns 85% directly for the winning bidder.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PROJECT_CLASS_THRESHOLDS.map((tier) => (
            <div
              key={tier.projectClass}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-center space-y-2"
            >
              <div className="text-3xl">{PROJECT_CLASS_EMOJI[tier.projectClass]}</div>
              <div className="font-semibold text-ink">{tier.label}</div>
              <div className="font-mono text-xs text-ink-muted uppercase">{tier.projectClass}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Featured Open Projects */}
      {featured.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-ink">Live Public Calls for Bid</h2>
            <Link to="/open-projects" className="text-sm font-medium text-brand-600 hover:underline">
              View all open projects →
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {featured.map((p) => (
              <Link
                key={p.id}
                to={`/projects/${p.id}`}
                className="card p-5 space-y-3 hover:border-brand-300 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-lg" title={p.classLabel}>
                    {p.classEmoji}
                  </span>
                  <span className="font-mono text-sm font-semibold text-emerald-700">
                    {formatCurrencyCents(p.rewardAmountCents, p.currency)}
                  </span>
                </div>
                <h3 className="font-semibold text-ink line-clamp-2">{p.title}</h3>
                <div className="text-xs text-ink-muted">{p.bidCount} tenders submitted</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Trust & Legal Footer Banner */}
      <section className="card bg-white p-8 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Layers className="h-4 w-4 text-brand-600" />
            Transparent Escrow, Dispute &amp; Legal Terms
          </div>
          <p className="text-xs text-ink-secondary">
            Review our platform rules, 15% fee structure, 48h auto-confirm, 5-day clearance, and chargeback policy before transacting.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs font-medium">
          <Link to="/legal/escrow-policy" className="btn-secondary">
            Escrow &amp; Chargeback Policy
          </Link>
          <Link to="/legal/terms" className="btn-secondary">
            Terms of Service
          </Link>
          <Link to="/legal/privacy" className="btn-secondary">
            Privacy Policy
          </Link>
        </div>
      </section>
    </div>
  );
}
