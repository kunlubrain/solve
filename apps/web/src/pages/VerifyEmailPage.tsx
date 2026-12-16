import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { refreshUser } = useAuth();
  const token = params.get('token') ?? '';
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Missing verification token.');
      return;
    }
    apiRequest('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then(async () => {
        await refreshUser();
        setStatus('ok');
        setMessage('Your email has been verified. You can now post CFBs, bid, and cash out.');
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Verification failed.');
      });
  }, [token, refreshUser]);

  return (
    <div className="mx-auto max-w-md py-12">
      <div className="card p-8 text-center space-y-4">
        {status === 'loading' && <p className="text-sm text-ink-muted">Verifying your email...</p>}
        {status === 'ok' && (
          <>
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <h1 className="text-xl font-bold text-ink">Email Verified</h1>
            <p className="text-sm text-ink-secondary">{message}</p>
            <Link to="/open-projects" className="btn-primary">
              Browse Open CFBs
            </Link>
          </>
        )}
        {status === 'error' && (
          <>
            <XCircle className="mx-auto h-10 w-10 text-rose-600" />
            <h1 className="text-xl font-bold text-ink">Verification Failed</h1>
            <p className="text-sm text-rose-700">{message}</p>
            <Link to="/auth" className="btn-secondary">
              Back to Sign In
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
