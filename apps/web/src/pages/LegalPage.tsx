import { Link, useParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

export function LegalPage() {
  const { doc } = useParams();
  const active = doc ?? 'escrow-policy';

  const tabClass = (key: string) =>
    `rounded-lg px-3 py-1.5 text-xs font-medium ${
      active === key
        ? 'bg-brand-600 text-white'
        : 'bg-white border border-slate-200 text-ink-secondary hover:bg-slate-50'
    }`;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-brand-600" />
          <h1 className="text-2xl font-bold text-ink">Legal &amp; Trust Center</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/legal/escrow-policy" className={tabClass('escrow-policy')}>
            Escrow &amp; Chargeback Policy
          </Link>
          <Link to="/legal/terms" className={tabClass('terms')}>
            Terms of Service
          </Link>
          <Link to="/legal/privacy" className={tabClass('privacy')}>
            Privacy Policy
          </Link>
        </div>
      </div>

      {active === 'escrow-policy' && (
        <article className="card p-8 space-y-5 text-sm leading-relaxed text-ink-secondary">
          <h2 className="text-xl font-bold text-ink">Escrow, Dispute &amp; Chargeback Policy</h2>
          <p>
            SolveMarket operates an outcome-first Call for Bids (CFB) escrow system powered by{' '}
            <strong>Airwallex</strong> for global pay-ins and cross-border payouts (including Mainland China).
          </p>
          <h3 className="text-base font-semibold text-ink">1. Escrow Funding &amp; Platform Fee</h3>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>All CFB projects must exceed <strong>$1,000 USD</strong>.</li>
            <li>Upon selecting a winning demo, the Procurer funds 100% of the CFB reward into escrow.</li>
            <li>Upon deliverable confirmation, <strong>85%</strong> is credited to the Winning Bidder&apos;s virtual balance and <strong>15%</strong> is retained as the platform fee.</li>
          </ul>
          <h3 className="text-base font-semibold text-ink">2. 48-Hour Auto-Confirm &amp; 5-Day Settlement Clearance</h3>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Winning Bidders must deliver a validated <code>.zip</code> work package.</li>
            <li>Procurers have <strong>48 hours</strong> to confirm the deliverable matches the live demo or open a Dispute. If no action is taken within 48 hours, the deliverable is automatically confirmed.</li>
            <li>Credited rewards and tips undergo a <strong>5-day clearance buffer</strong> before becoming eligible for cashout. Cashout requests must be positive and strictly less than <code>integer(available balance)</code>.</li>
          </ul>
          <h3 className="text-base font-semibold text-ink">3. Disputes &amp; Chargebacks</h3>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Disputes start in a private room restricted to the Procurer and Winning Bidder.</li>
            <li>If unresolved, the dispute is escalated to an independent Tech Expert who evaluates the original CFB, live demo, and delivered <code>.zip</code> artifact.</li>
            <li>Filing an unauthorized bank/card chargeback while an escrow or dispute is active violates these terms. SolveMarket preserves full audit logs (specs, demo URLs, timestamps, `.zip` hashes, and Expert rulings) as binding chargeback evidence.</li>
          </ul>
        </article>
      )}

      {active === 'terms' && (
        <article className="card p-8 space-y-5 text-sm leading-relaxed text-ink-secondary">
          <h2 className="text-xl font-bold text-ink">Terms of Service</h2>
          <p>
            By registering an account on SolveMarket, you agree to provide accurate identity information,
            verify your email address, and abide by our blind-bidding and deliverable integrity rules.
          </p>
          <h3 className="text-base font-semibold text-ink">Procurer Responsibilities</h3>
          <p>
            Procurers must publish complete, lawful work packages with clear acceptance criteria and
            only raise disputes when the delivered <code>.zip</code> package materially fails to match
            the winning live demo.
          </p>
          <h3 className="text-base font-semibold text-ink">Bidder Responsibilities</h3>
          <p>
            Bidders may submit at most one active bid per project and must deliver original work
            matching their live demo URL or screenshots without malicious code or unauthorized third-party IP.
          </p>
        </article>
      )}

      {active === 'privacy' && (
        <article className="card p-8 space-y-5 text-sm leading-relaxed text-ink-secondary">
          <h2 className="text-xl font-bold text-ink">Privacy Policy</h2>
          <p>
            SolveMarket collects only the account, project, payment reference, and audit data needed to
            operate the marketplace securely.
          </p>
          <h3 className="text-base font-semibold text-ink">Blind Bidding Anonymity</h3>
          <p>
            Bidder names and emails are never displayed on project bid cards or Q&amp;A threads;
            instead, deterministic per-project hashes (e.g., <code>Bidder-7A3F</code>) are shown.
          </p>
          <h3 className="text-base font-semibold text-ink">Public vs. Members-Only Projects</h3>
          <p>
            Procurers control whether a published project is <strong>Members Only</strong> (default,
            excluded from search engines) or <strong>Public</strong> (indexed via <code>sitemap.xml</code>).
          </p>
        </article>
      )}
    </div>
  );
}
