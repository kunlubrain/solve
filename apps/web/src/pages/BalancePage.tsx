import { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react';
import { formatCurrencyCents, validateCashoutAmount } from '@solve/shared';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

interface WalletTransaction {
  id: string;
  projectId: string | null;
  type: string;
  amountCents: number;
  description: string;
  providerRef: string | null;
  availableAt: string | null;
  createdAt: string;
}

interface WalletResponse {
  virtualBalanceCents: number;
  availableBalanceCents: number;
  pendingClearanceCents: number;
  integerBalanceDollars: number;
  currency: string;
  transactions: WalletTransaction[];
}

export function BalancePage() {
  const { refreshUser } = useAuth();
  const [wallet, setWallet] = useState<WalletResponse | null>(null);
  const [amountDollars, setAmountDollars] = useState('');
  const [destinationLabel, setDestinationLabel] = useState('Chase Checking ****4242');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const res = await apiRequest<WalletResponse>('/wallet');
    setWallet(res);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCashout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet) return;
    setError(null);
    setSuccess(null);

    const parsedAmount = Number(amountDollars);
    const check = validateCashoutAmount(parsedAmount, wallet.availableBalanceCents);
    if (!check.valid) {
      setError(check.reason ?? 'Invalid cashout amount');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ payoutRef: string; amountCents: number }>('/wallet/cashout', {
        method: 'POST',
        body: JSON.stringify({
          amountDollars: parsedAmount,
          destinationLabel,
        }),
      });
      setSuccess(
        `Cashed out ${formatCurrencyCents(res.amountCents)} (Ref: ${res.payoutRef}).`,
      );
      setAmountDollars('');
      await refreshUser();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cashout failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!wallet) {
    return <div className="card p-8 text-center text-sm text-ink-muted">Loading balance...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Virtual Balance & Cashout</h1>
        <p className="text-sm text-ink-secondary">
          Rewards and tips (85%) are credited to your virtual account. Cash out anytime to your bank or card.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card p-6 space-y-3 bg-gradient-to-br from-white to-emerald-50/50">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            <Wallet className="h-4 w-4 text-emerald-600" />
            Available to Cash Out
          </div>
          <div className="font-mono text-3xl font-bold text-ink">
            {formatCurrencyCents(wallet.availableBalanceCents, wallet.currency)}
          </div>
          <div className="text-xs text-ink-secondary space-y-1">
            <div>
              Integer available: <span className="font-mono font-semibold">${wallet.integerBalanceDollars}</span>
            </div>
            <div>
              Pending 5-day clearance:{' '}
              <span className="font-mono font-medium text-amber-700">
                {formatCurrencyCents(wallet.pendingClearanceCents, wallet.currency)}
              </span>
            </div>
            <div>
              Total balance: <span className="font-mono">{formatCurrencyCents(wallet.virtualBalanceCents, wallet.currency)}</span>
            </div>
          </div>
        </div>

        <form onSubmit={handleCashout} className="card p-6 space-y-4 lg:col-span-2">
          <h2 className="text-base font-semibold text-ink">Cash Out to Bank Account / Card</h2>
          <p className="text-xs text-ink-secondary">
            Rule [p13]: Amount must be positive and strictly less than{' '}
            <span className="font-mono font-semibold">integer(current balance) = ${wallet.integerBalanceDollars}</span>.
          </p>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {success}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">
                Cashout Amount (USD)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountDollars}
                onChange={(e) => setAmountDollars(e.target.value)}
                placeholder="e.g. 500"
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">
                Destination Account / Card
              </label>
              <input
                type="text"
                required
                value={destinationLabel}
                onChange={(e) => setDestinationLabel(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary">
            Cash Out Funds
          </button>
        </form>
      </div>

      <section className="card overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-ink">Transaction Ledger</h2>
        </div>
        {wallet.transactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">No transactions yet.</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {wallet.transactions.map((tx) => {
              const isCredit = tx.amountCents >= 0;
              return (
                <div key={tx.id} className="flex items-center justify-between px-6 py-4 text-sm">
                  <div className="flex items-center gap-3">
                    <div
                      className={`rounded-full p-2 ${
                        isCredit ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <div className="font-medium text-ink">{tx.description}</div>
                      <div className="text-xs text-ink-muted">
                        {new Date(tx.createdAt).toLocaleString()}
                        {tx.availableAt ? ` · Clears ${new Date(tx.availableAt).toLocaleDateString()}` : ''}
                        {tx.providerRef ? ` · ${tx.providerRef}` : ''}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`font-mono font-semibold ${
                      isCredit ? 'text-emerald-700' : 'text-ink'
                    }`}
                  >
                    {isCredit ? '+' : ''}
                    {formatCurrencyCents(tx.amountCents, wallet.currency)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
