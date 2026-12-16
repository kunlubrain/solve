import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, MailWarning, Send, ShieldAlert } from 'lucide-react';
import { DISPUTE_STATUSES } from '@solve/shared';
import { apiRequest } from '../lib/api';

interface DisputeDetail {
  dispute: {
    id: string;
    projectId: string;
    status: string;
    reason: string;
    expertVerdict: string | null;
    expertComment: string | null;
    escalatedAt: string | null;
    resolvedAt: string | null;
  };
  project: {
    id: string;
    title: string;
    status: string;
  } | null;
  viewerRole: 'procurer' | 'bidder';
  messages: {
    id: string;
    senderRole: string;
    senderLabel: string;
    body: string;
    createdAt: string;
  }[];
}

export function DisputePage() {
  const { id } = useParams();
  const [data, setData] = useState<DisputeDetail | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await apiRequest<DisputeDetail>(`/disputes/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dispute');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !body.trim()) return;
    await apiRequest(`/disputes/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
    setBody('');
    await load();
  };

  const handleEscalate = async () => {
    if (!id) return;
    const res = await apiRequest<{ expertNotifiedEmail: string; expertReviewPath: string }>(
      `/disputes/${id}/escalate`,
      { method: 'POST' },
    );
    setInfo(
      `Tech Expert (${res.expertNotifiedEmail}) has been notified via email with the Project ID, link, and deliverable.`,
    );
    await load();
  };

  const handleResolveByProcurer = async () => {
    if (!id) return;
    await apiRequest(`/disputes/${id}/resolve-by-procurer`, { method: 'POST' });
    setInfo('Dispute resolved and deliverable confirmed! 85% reward released to Bidder.');
    await load();
  };

  if (error) {
    return (
      <div className="card border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">{error}</div>
    );
  }

  if (!data) {
    return <div className="card p-8 text-center text-sm text-ink-muted">Loading dispute...</div>;
  }

  const { dispute, project, viewerRole, messages } = data;
  const isResolved =
    dispute.status === DISPUTE_STATUSES.RESOLVED_PROCURER_WIN ||
    dispute.status === DISPUTE_STATUSES.RESOLVED_BIDDER_WIN;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-rose-700">
            <ShieldAlert className="h-5 w-5" />
            <h1 className="text-xl font-bold text-ink">Dispute Resolution Room</h1>
          </div>
          <span className="rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-semibold text-rose-700">
            {dispute.status}
          </span>
        </div>

        <p className="text-xs text-ink-muted">
          Private to Procurer and Winning Bidder only. Tech Expert does not have access to this private chat.
        </p>

        {project && (
          <div className="text-sm">
            Project:{' '}
            <Link to={`/projects/${project.id}`} className="font-semibold text-brand-600 hover:underline">
              {project.title}
            </Link>
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Dispute Reason
          </div>
          <p className="mt-1 text-ink">{dispute.reason}</p>
        </div>

        {info && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {info}
          </div>
        )}

        {!isResolved && (
          <div className="flex flex-wrap gap-3 pt-1">
            {viewerRole === 'procurer' && (
              <button
                type="button"
                onClick={() => void handleResolveByProcurer()}
                className="btn-primary"
              >
                <CheckCircle2 className="h-4 w-4" />
                Issue Resolved — Confirm Deliverable
              </button>
            )}
            {dispute.status === DISPUTE_STATUSES.OPEN && (
              <button type="button" onClick={() => void handleEscalate()} className="btn-secondary">
                <MailWarning className="h-4 w-4 text-amber-600" />
                Escalate to Tech Expert
              </button>
            )}
          </div>
        )}
      </div>

      <div className="card p-6 space-y-4">
        <h2 className="text-base font-semibold text-ink">Communication Thread</h2>
        <div className="space-y-3">
          {messages.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No messages yet. Bidder can help Procurer troubleshoot or clarify setup steps here.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg border p-3.5 ${
                  m.senderRole === 'expert'
                    ? 'border-brand-200 bg-brand-50/50'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-ink">{m.senderLabel}</span>
                  <span className="text-ink-muted">{new Date(m.createdAt).toLocaleString()}</span>
                </div>
                <p className="mt-1.5 text-sm text-ink whitespace-pre-wrap">{m.body}</p>
              </div>
            ))
          )}
        </div>

        {!isResolved && (
          <form onSubmit={handleSend} className="flex gap-2 pt-2">
            <input
              type="text"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write a message..."
              className="input-field flex-1"
            />
            <button type="submit" className="btn-primary">
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
