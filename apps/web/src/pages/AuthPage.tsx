import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { USER_ROLES } from '@solve/shared';
import { useAuth } from '../context/AuthContext';
import { apiRequest, IS_MOCK_API } from '../lib/api';
import { DEMO_ACCOUNTS } from '../lib/mockApi';

export function AuthPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<string>(USER_ROLES.BOTH);
  const [bio, setBio] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (mode === 'forgot') {
        await apiRequest('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setInfo('If an account exists for that email, a password reset link has been sent.');
      } else if (mode === 'login') {
        await login(email, password);
        navigate('/open-projects');
      } else {
        await register({ email, password, displayName, role, bio: bio || undefined });
        navigate('/open-projects');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="card p-8 space-y-6">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-bold text-ink">
            {mode === 'login' ? 'Sign in to SolveMarket' : 'Create your account'}
          </h1>
          <p className="text-sm text-ink-secondary">
            {mode === 'login'
              ? 'Access your Procurer CFBs, Bidder submissions, and virtual balance.'
              : 'Post work packages or submit live demos to earn 85% rewards.'}
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-md py-1.5 transition-colors ${
              mode === 'login' ? 'bg-white text-ink shadow-sm' : 'text-ink-secondary'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-md py-1.5 transition-colors ${
              mode === 'register' ? 'bg-white text-ink shadow-sm' : 'text-ink-secondary'
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-secondary">Display Name</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-secondary">Primary Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="input-field"
                >
                  <option value={USER_ROLES.BOTH}>Both Procurer & Bidder</option>
                  <option value={USER_ROLES.PROCURER}>Procurer (Post CFBs)</option>
                  <option value={USER_ROLES.BIDDER}>Bidder (Solve & Earn)</option>
                </select>
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-secondary">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="input-field"
            />
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-medium text-ink-secondary">Password</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                      setInfo(null);
                    }}
                    className="text-xs text-brand-600 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="input-field"
              />
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">Bio (Optional)</label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Full-stack engineer / ML researcher..."
                className="input-field"
              />
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
            {submitting
              ? 'Please wait...'
              : mode === 'forgot'
                ? 'Send Reset Link'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
          </button>
          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="btn-secondary w-full"
            >
              Back to Sign In
            </button>
          )}
        </form>

        {IS_MOCK_API && (
          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted text-center">
              Quick Demo Sign-In (Mock Mode)
            </div>
            <div className="grid gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={async () => {
                    setError(null);
                    setSubmitting(true);
                    try {
                      await login(acc.email, acc.password);
                      navigate('/open-projects');
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Login failed');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="btn-secondary w-full justify-between text-xs"
                >
                  <span className="font-semibold text-ink">{acc.label}</span>
                  <span className="font-mono text-ink-muted">{acc.email}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
