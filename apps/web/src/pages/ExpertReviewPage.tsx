import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, ExternalLink, GitBranch, Scale } from 'lucide-react';
import { DELIVERY_METHODS, EXPERT_VERDICTS } from '@solve/shared';
import { apiRequest, getStorageUrl } from '../lib/api';

interface ExpertDisputeData {
  dispute: {
    id: string;
    projectId: string;
    status: string;
    reason: string;
    expertVerdict: string | null;
    expertComment: string | null;
  };
  project: {
    id: string;
    title: string;
    description: string;
    acceptanceCriteria: string;
  } | null;
  winningBidDemo: {
    liveUrl: string | null;
    summary: string;
  } | null;
  deliverable: {
    deliveryMethod: string;
    packageKey: string | null;
    packageFilename: string | null;
    gitRepoUrl: string | null;
    gitCommitRef: string | null;
    notes: string | null;
  } | null;
}

export function ExpertReviewPage() {
  const { token } = useParams();
  const [data, setData] = useState<ExpertDisputeData | null>(null);
  const [verdict, setVerdict] = useState<string>(EXPERT_VERDICTS.BIDDER_WIN);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    apiRequest<ExpertDisputeData>(`/expert/disputes/${token}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Invalid token'));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    try {
      await apiRequest(`/expert/disputes/${token}/verdict`, {
        method: 'POST',
        body: JSON.stringify({ verdict, comment }),
      });
      setDone(true);
      const refreshed = await apiRequest<ExpertDisputeData>(`/expert/disputes/${token}`);
      setData(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit verdict');
    }
  };

  if (error) {
    return (
      <div className="mx-auto max-w-2xl card border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  if (!data) {
    return <div className="card p-8 text-center text-sm text-ink-muted">Loading expert review...</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="card p-6 space-y-4">
        <div className="flex items-center gap-2 text-brand-700">
          <Scale className="h-5 w-5" />
          <h1 className="text-xl font-bold text-ink">Tech Expert Independent Review</h1>
        </div>
        <p className="text-xs text-ink-secondary">
          Isolated verification view. You are reviewing the original CFB, live demo URL, and delivered package without access to the private Procurer-Bidder dispute thread.
        </p>

        {data.project && (
          <div className="space-y-2 border-t border-slate-200 pt-4 text-sm">
            <div className="font-mono text-xs text-ink-muted">Project ID: {data.project.id}</div>
            <h2 className="text-lg font-semibold text-ink">{data.project.title}</h2>
            <p className="text-ink-secondary whitespace-pre-wrap">{data.project.acceptanceCriteria}</p>
          </div>
        )}

        {data.winningBidDemo?.liveUrl && (
          <div className="text-sm">
            <a
              href={data.winningBidDemo.liveUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-brand-600 hover:underline"
            >
              <ExternalLink className="h-4 w-4" />
              Original Live Demo URL: {data.winningBidDemo.liveUrl}
            </a>
          </div>
        )}

        {data.deliverable && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Delivered Artifact
            </div>
            {data.deliverable.deliveryMethod === DELIVERY_METHODS.ZIP_UPLOAD && data.deliverable.packageKey ? (
              <a
                href={getStorageUrl(data.deliverable.packageKey)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-brand-600 hover:underline"
              >
                <Download className="h-4 w-4" />
                {data.deliverable.packageFilename ?? 'Download Package'}
              </a>
            ) : (
              <div className="flex items-center gap-2 font-mono text-xs">
                <GitBranch className="h-4 w-4" />
                {data.deliverable.gitRepoUrl} ({data.deliverable.gitCommitRef})
              </div>
            )}
          </div>
        )}
      </div>

      {data.dispute.expertVerdict || done ? (
        <div className="card border-emerald-200 bg-emerald-50 p-6 space-y-2">
          <div className="font-semibold text-emerald-900">
            Final Ruling Recorded: {data.dispute.expertVerdict}
          </div>
          <p className="text-sm text-emerald-800">{data.dispute.expertComment}</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card p-6 space-y-4">
          <h2 className="text-base font-semibold text-ink">Submit Final Expert Verdict</h2>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={verdict === EXPERT_VERDICTS.BIDDER_WIN}
                onChange={() => setVerdict(EXPERT_VERDICTS.BIDDER_WIN)}
              />
              <span>
                <strong>Bidder Win</strong> — Deliverable is correct (posts comment & auto-confirms reward)
              </span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={verdict === EXPERT_VERDICTS.PROCURER_WIN}
                onChange={() => setVerdict(EXPERT_VERDICTS.PROCURER_WIN)}
              />
              <span>
                <strong>Procurer Win</strong> — Deliverable is flawed (refunds Procurer & increments Bidder Disputes +1)
              </span>
            </label>
          </div>
          <textarea
            rows={4}
            required
            minLength={5}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Document your reproduction steps and findings..."
            className="input-field"
          />
          <button type="submit" className="btn-primary">
            Submit Final Verdict
          </button>
        </form>
      )}
    </div>
  );
}
