import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BID_DEMO_TYPES,
  DELIVERY_METHODS,
  formatCurrencyCents,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
} from '@solve/shared';
import { CountdownTimer } from '../components/CountdownTimer';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { apiRequest, getStorageUrl, uploadFile } from '../lib/api';

interface Attachment {
  key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

interface BidItem {
  id: string;
  bidderAlias: string;
  isMine: boolean;
  demoType: string;
  liveUrl: string | null;
  screenshots: Attachment[];
  summary: string;
  status: string;
  tipAmountCents: number;
  createdAt: string;
}

interface CommentItem {
  id: string;
  authorLabel: string;
  isProcurer: boolean;
  body: string;
  createdAt: string;
}

interface DeliverableItem {
  id: string;
  deliveryMethod: string;
  packageKey: string | null;
  packageFilename: string | null;
  gitRepoUrl: string | null;
  gitCommitRef: string | null;
  notes: string | null;
  submittedAt: string;
  confirmedAt: string | null;
}

interface ProjectDetailResponse {
  project: {
    id: string;
    title: string;
    description: string;
    acceptanceCriteria: string;
    rewardAmountCents: number;
    currency: string;
    status: string;
    visibility: string;
    submissionDeadline: string | null;
    projectClass: string;
    classEmoji: string;
    classLabel: string;
    evalDescription: string | null;
    hasEvalScript: boolean;
    targetGitRepo: string | null;
    attachments: Attachment[];
    winningBidId: string | null;
    autoConfirmAt: string | null;
    isProcurer: boolean;
    isWinningBidder: boolean;
    createdAt: string;
  };
  procurerStats: {
    totalProjects: number;
    openProjects: number;
    acceptedProjects: number;
    totalPrizePaidCents: number;
    disputesLostCount: number;
  };
  bids: BidItem[];
  comments: CommentItem[];
  deliverable: DeliverableItem | null;
  disputeLink: { id: string; status: string } | null;
}

export function ProjectDetailPage() {
  const { id } = useParams();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<ProjectDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Bid submission state
  const [demoType, setDemoType] = useState<string>(BID_DEMO_TYPES.LIVE_URL);
  const [liveUrl, setLiveUrl] = useState('');
  const [screenshots, setScreenshots] = useState<Attachment[]>([]);
  const [bidSummary, setBidSummary] = useState('');

  // Comment state
  const [commentBody, setCommentBody] = useState('');

  // Deliverable submission state (zip-only)
  const [packageFile, setPackageFile] = useState<Attachment | null>(null);
  const [deliveryNotes, setDeliveryNotes] = useState('');

  // Edit existing bid state
  const [editingBidId, setEditingBidId] = useState<string | null>(null);
  const [editLiveUrl, setEditLiveUrl] = useState('');
  const [editSummary, setEditSummary] = useState('');

  // External link safety warning
  const [pendingExternalUrl, setPendingExternalUrl] = useState<string | null>(null);

  // Update deadline state (Procurer)
  const [newDeadline, setNewDeadline] = useState('');

  // Null acceptance tipping modal state
  const [showNullModal, setShowNullModal] = useState(false);
  const [tipAmounts, setTipAmounts] = useState<Record<string, string>>({});

  // Dispute modal state
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ProjectDetailResponse>(`/projects/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Dynamic SEO meta tags for public vs members-only projects
  useEffect(() => {
    if (!data?.project) return;
    const p = data.project;
    const isPublic = p.visibility === PROJECT_VISIBILITIES.PUBLIC && p.status === PROJECT_STATUSES.OPEN;
    document.title = `${p.title} (${p.classEmoji} ${formatCurrencyCents(p.rewardAmountCents, p.currency)}) — SolveMarket`;

    let robotsMeta = document.querySelector('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.setAttribute('name', 'robots');
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.setAttribute('content', isPublic ? 'index, follow' : 'noindex, nofollow');

    let descMeta = document.querySelector('meta[name="description"]');
    if (!descMeta) {
      descMeta = document.createElement('meta');
      descMeta.setAttribute('name', 'description');
      document.head.appendChild(descMeta);
    }
    descMeta.setAttribute('content', isPublic ? p.description.slice(0, 160) : 'Private SolveMarket CFB');
  }, [data]);

  const handlePublish = async () => {
    if (!id) return;
    await apiRequest(`/projects/${id}/publish`, { method: 'POST' });
    await load();
  };

  const handleTerminate = async () => {
    if (!id || !window.confirm('Terminate and hide this project from everyone else?')) return;
    await apiRequest(`/projects/${id}/terminate`, { method: 'POST' });
    await load();
  };

  const handleDelete = async () => {
    if (!id || !window.confirm('Permanently wipe this project from the database?')) return;
    await apiRequest(`/projects/${id}`, { method: 'DELETE' });
    navigate('/procurer/projects');
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const uploaded = await uploadFile(file);
    setScreenshots((prev) => [...prev, uploaded]);
  };

  const handleBidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    try {
      await apiRequest(`/projects/${id}/bids`, {
        method: 'POST',
        body: JSON.stringify({
          demoType,
          liveUrl: liveUrl || null,
          screenshots,
          summary: bidSummary,
        }),
      });
      setLiveUrl('');
      setScreenshots([]);
      setBidSummary('');
      setActionMsg('Your blind bid has been submitted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit bid');
    }
  };

  const handleAcceptBid = async (bidId: string, alias: string) => {
    if (!id || !data) return;
    const confirmed = window.confirm(
      `Accept ${alias} and complete escrow payment of ${formatCurrencyCents(data.project.rewardAmountCents, data.project.currency)}?`,
    );
    if (!confirmed) return;
    try {
      await apiRequest(`/projects/${id}/accept-bid/${bidId}`, { method: 'POST' });
      setActionMsg(`Bid from ${alias} accepted and funded! Waiting for full deliverable.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept bid');
    }
  };

  const handleNullAcceptance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    const tips = Object.entries(tipAmounts)
      .map(([bidId, val]) => ({ bidId, amountDollars: Number(val) }))
      .filter((t) => Number.isFinite(t.amountDollars) && t.amountDollars > 0);
    try {
      await apiRequest(`/projects/${id}/null-acceptance`, {
        method: 'POST',
        body: JSON.stringify({ tips }),
      });
      setShowNullModal(false);
      setActionMsg('Project closed with null acceptance.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close project');
    }
  };

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const uploaded = await uploadFile(file, 'deliverable_zip');
      setPackageFile(uploaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid zip upload');
    }
  };

  const handleDeliverableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !packageFile) {
      setError('Please upload a valid .zip deliverable package.');
      return;
    }
    try {
      await apiRequest(`/projects/${id}/deliverable`, {
        method: 'POST',
        body: JSON.stringify({
          deliveryMethod: DELIVERY_METHODS.ZIP_UPLOAD,
          packageKey: packageFile.key,
          packageFilename: packageFile.filename,
          notes: deliveryNotes || null,
        }),
      });
      setActionMsg('Full .zip deliverable submitted! 48-hour confirmation window started.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit deliverable');
    }
  };

  const handleEditBidSubmit = async (e: React.FormEvent, bidId: string) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    try {
      await apiRequest(`/projects/${id}/bids/${bidId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          liveUrl: editLiveUrl || null,
          summary: editSummary,
        }),
      });
      setEditingBidId(null);
      setActionMsg('Your bid was updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update bid');
    }
  };

  const handleWithdrawBid = async (bidId: string) => {
    if (!id || !window.confirm('Withdraw your bid from this project?')) return;
    setError(null);
    try {
      await apiRequest(`/projects/${id}/bids/${bidId}`, { method: 'DELETE' });
      setActionMsg('Your bid was withdrawn.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to withdraw bid');
    }
  };

  const handleUpdateDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !newDeadline) return;
    setError(null);
    try {
      await apiRequest(`/projects/${id}/deadline`, {
        method: 'PATCH',
        body: JSON.stringify({ submissionDeadline: new Date(newDeadline).toISOString() }),
      });
      setNewDeadline('');
      setActionMsg('Submission deadline updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update deadline');
    }
  };

  const handleConfirmDeliverable = async () => {
    if (!id) return;
    try {
      await apiRequest(`/projects/${id}/confirm-deliverable`, { method: 'POST' });
      setActionMsg('Deliverable confirmed! Project is Accepted and 85% reward credited to Bidder.');
      await refreshUser();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm deliverable');
    }
  };

  const handleOpenDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      const res = await apiRequest<{ disputeId: string }>(`/projects/${id}/dispute`, {
        method: 'POST',
        body: JSON.stringify({ reason: disputeReason }),
      });
      navigate(`/disputes/${res.disputeId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open dispute');
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !commentBody.trim()) return;
    try {
      await apiRequest(`/projects/${id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody }),
      });
      setCommentBody('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment');
    }
  };

  if (loading) {
    return <div className="card p-10 text-center text-sm text-ink-muted">Loading project...</div>;
  }

  if (error && !data) {
    return (
      <div className="card p-8 text-center text-sm text-rose-700 bg-rose-50 border-rose-200">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { project, procurerStats, bids, comments, deliverable, disputeLink } = data;
  const myBid = bids.find((b) => b.isMine);
  const isDeadlinePassed = Boolean(
    project.submissionDeadline && project.submissionDeadline < new Date().toISOString(),
  );

  return (
    <div className="space-y-8">
      {actionMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {actionMsg}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {disputeLink && (
        <div className="card border-rose-200 bg-rose-50/70 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-sm text-rose-900">
            <ShieldAlert className="h-5 w-5 text-rose-600" />
            <span>
              This project has a Dispute record (<strong>{disputeLink.status}</strong>). Only Procurer and Winning Bidder can access the Dispute room.
            </span>
          </div>
          <Link to={`/disputes/${disputeLink.id}`} className="btn-danger">
            Open Dispute Page
          </Link>
        </div>
      )}

      {/* Project Header & Specification */}
      <section className="card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={project.status} />
              <span
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-ink"
                title={project.classLabel}
              >
                <span>{project.classEmoji}</span>
                <span>{project.classLabel}</span>
              </span>
              {project.visibility === PROJECT_VISIBILITIES.PUBLIC ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  <Globe className="h-3 w-3" /> Public (SEO)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-ink-muted">
                  <Lock className="h-3 w-3" /> Members Only
                </span>
              )}
              <span className="font-mono text-xs text-ink-muted">ID: {project.id}</span>
              {project.submissionDeadline && (
                <CountdownTimer targetIso={project.submissionDeadline} label="Bid Deadline" />
              )}
            </div>
            <h1 className="text-2xl font-bold text-ink sm:text-3xl">{project.title}</h1>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-right shrink-0">
            <div className="text-xs font-medium text-emerald-700">CFB Reward (85% to Bidder)</div>
            <div className="font-mono text-xl font-bold text-emerald-800">
              {formatCurrencyCents(project.rewardAmountCents, project.currency)}
            </div>
          </div>
        </div>

        {/* Procurer Management Bar */}
        {project.isProcurer && (
          <div className="flex flex-wrap items-center gap-2 border-y border-slate-200 py-3">
            {project.status === PROJECT_STATUSES.DRAFT && (
              <>
                <Link to={`/procurer/projects/${project.id}/edit`} className="btn-secondary">
                  Edit Draft
                </Link>
                <button type="button" onClick={() => void handlePublish()} className="btn-primary">
                  Publish CFB
                </button>
              </>
            )}
            {project.status === PROJECT_STATUSES.OPEN && (
              <>
                <button
                  type="button"
                  onClick={() => setShowNullModal(true)}
                  className="btn-secondary"
                >
                  Accept None (Null Acceptance)
                </button>
                <button type="button" onClick={() => void handleTerminate()} className="btn-secondary">
                  Terminate Project
                </button>
                <form onSubmit={handleUpdateDeadline} className="flex items-center gap-1.5">
                  <input
                    type="datetime-local"
                    required
                    value={newDeadline}
                    onChange={(e) => setNewDeadline(e.target.value)}
                    className="input-field py-1.5 text-xs w-48"
                  />
                  <button type="submit" className="btn-secondary py-1.5 text-xs">
                    Update Deadline
                  </button>
                </form>
              </>
            )}
            {(project.status === PROJECT_STATUSES.DRAFT ||
              project.status === PROJECT_STATUSES.OPEN ||
              project.status === PROJECT_STATUSES.TERMINATED ||
              project.status === PROJECT_STATUSES.CLOSED_NO_WINNER) && (
              <button type="button" onClick={() => void handleDelete()} className="btn-danger ml-auto">
                <Trash2 className="h-4 w-4" />
                Delete Permanently
              </button>
            )}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-5">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-muted">
                Work Package Specification
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                {project.description}
              </p>
            </div>

            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-muted">
                Acceptance Criteria
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                {project.acceptanceCriteria}
              </p>
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Procurer Track Record
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="font-mono text-sm font-bold text-ink">{procurerStats.totalProjects}</div>
                  <div className="text-[11px] text-ink-muted">Past CFBs</div>
                </div>
                <div>
                  <div className="font-mono text-sm font-bold text-emerald-700">
                    {formatCurrencyCents(procurerStats.totalPrizePaidCents, project.currency)}
                  </div>
                  <div className="text-[11px] text-ink-muted">Prize Paid</div>
                </div>
                <div>
                  <div className="font-mono text-sm font-bold text-rose-700">
                    {procurerStats.disputesLostCount}
                  </div>
                  <div className="text-[11px] text-ink-muted">Disputes Lost</div>
                </div>
              </div>
            </div>

            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Package Details
            </h3>
            {project.hasEvalScript && (
              <div className="rounded-lg border border-brand-200 bg-brand-50 p-3 text-xs text-brand-800">
                <div className="font-semibold">Includes Auto-Eval Script</div>
                {project.evalDescription && <p className="mt-1">{project.evalDescription}</p>}
              </div>
            )}
            {project.targetGitRepo && (
              <div className="text-xs">
                <span className="font-medium text-ink-secondary">Target Git Repo:</span>
                <div className="mt-0.5 break-all font-mono text-ink">{project.targetGitRepo}</div>
              </div>
            )}
            <div>
              <div className="text-xs font-medium text-ink-secondary mb-1.5">
                Attachments ({project.attachments.length})
              </div>
              {project.attachments.length === 0 ? (
                <p className="text-xs text-ink-muted">No files attached.</p>
              ) : (
                <ul className="space-y-1.5">
                  {project.attachments.map((att) => (
                    <li key={att.key}>
                      <a
                        href={getStorageUrl(att.key)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {att.filename}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Winning Bidder Delivery Form [d2] */}
      {project.isWinningBidder && project.status === PROJECT_STATUSES.PENDING_DELIVERY && (
        <section className="card border-amber-200 bg-amber-50/50 p-6 space-y-4">
          <div className="flex items-center gap-2 text-amber-900">
            <Upload className="h-5 w-5 text-amber-600" />
            <h2 className="text-lg font-semibold">You Won! Deliver Full Work Package</h2>
          </div>
          <p className="text-sm text-amber-800">
            Procurer has funded the escrow. Upload a single archive (e.g. .zip) or push to the specified Git repository.
          </p>

          <form onSubmit={handleDeliverableSubmit} className="space-y-4 bg-white rounded-xl border border-amber-200 p-5">
            <div className="text-sm font-medium text-ink">
              Upload Final Source Package (<code>.zip</code> only)
            </div>
            <div>
              <input type="file" accept=".zip" onChange={(e) => void handleZipUpload(e)} />
              {packageFile && (
                <p className="mt-1 text-xs text-emerald-700 font-medium">
                  Validated &amp; Uploaded: {packageFile.filename}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">Delivery Notes</label>
              <textarea
                rows={2}
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
                placeholder="Instructions to run or verify..."
                className="input-field"
              />
            </div>

            <button type="submit" className="btn-primary">
              Submit Full Deliverable
            </button>
          </form>
        </section>
      )}

      {/* Deliverable Review Panel for Procurer & Winning Bidder [d2] */}
      {deliverable && (
        <section className="card border-sky-200 bg-sky-50/40 p-6 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-semibold text-ink flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-sky-600" />
              Final Deliverable Submitted
            </h2>
            {project.status === PROJECT_STATUSES.DELIVERED && project.autoConfirmAt && (
              <CountdownTimer targetIso={project.autoConfirmAt} label="Auto-Confirms In" />
            )}
          </div>

          <div className="rounded-lg bg-white border border-slate-200 p-4 text-sm space-y-2">
            {deliverable.deliveryMethod === DELIVERY_METHODS.ZIP_UPLOAD && deliverable.packageKey ? (
              <a
                href={getStorageUrl(deliverable.packageKey)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 font-medium text-brand-600 hover:underline"
              >
                <Download className="h-4 w-4" />
                Download {deliverable.packageFilename ?? 'Deliverable Package'}
              </a>
            ) : (
              <div className="flex items-center gap-2 font-mono text-xs">
                <GitBranch className="h-4 w-4 text-ink-secondary" />
                <span>{deliverable.gitRepoUrl}</span>
                {deliverable.gitCommitRef && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5">{deliverable.gitCommitRef}</span>
                )}
              </div>
            )}
            {deliverable.notes && <p className="text-ink-secondary">{deliverable.notes}</p>}
          </div>

          {project.isProcurer && project.status === PROJECT_STATUSES.DELIVERED && (
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => void handleConfirmDeliverable()} className="btn-primary">
                <CheckCircle2 className="h-4 w-4" />
                Confirm Deliverable Works (Release 85% Reward)
              </button>
              <button
                type="button"
                onClick={() => setShowDisputeModal(true)}
                className="btn-danger"
              >
                <AlertTriangle className="h-4 w-4" />
                Resolve Dispute
              </button>
            </div>
          )}
        </section>
      )}

      {/* Submit Bid Form (1 active bid per bidder, while open and before deadline) */}
      {user && !project.isProcurer && project.status === PROJECT_STATUSES.OPEN && !myBid && !isDeadlinePassed && (
        <section className="card p-6 space-y-4">
          <h2 className="text-lg font-semibold text-ink">Submit Your Live Demo / Preview Bid</h2>
          <p className="text-xs text-ink-secondary">
            Your identity is hidden as an anonymized <span className="font-mono">Bidder-XXXX</span> hash.
            Submit a live URL (e.g. Vercel/Railway/Render) and/or screenshots of your completed solution.
          </p>

          <form onSubmit={handleBidSubmit} className="space-y-4">
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={demoType === BID_DEMO_TYPES.LIVE_URL}
                  onChange={() => setDemoType(BID_DEMO_TYPES.LIVE_URL)}
                />
                Live Demo URL
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={demoType === BID_DEMO_TYPES.SCREENSHOTS}
                  onChange={() => setDemoType(BID_DEMO_TYPES.SCREENSHOTS)}
                />
                Screenshots (e.g. Data Labelling)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={demoType === BID_DEMO_TYPES.BOTH}
                  onChange={() => setDemoType(BID_DEMO_TYPES.BOTH)}
                />
                Both
              </label>
            </div>

            {(demoType === BID_DEMO_TYPES.LIVE_URL || demoType === BID_DEMO_TYPES.BOTH) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-secondary">Live Demo URL</label>
                <input
                  type="url"
                  required
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  placeholder="https://my-demo.vercel.app"
                  className="input-field"
                />
              </div>
            )}

            {(demoType === BID_DEMO_TYPES.SCREENSHOTS || demoType === BID_DEMO_TYPES.BOTH) && (
              <div className="space-y-2">
                <label className="btn-secondary cursor-pointer">
                  <ImageIcon className="h-4 w-4" />
                  Upload Screenshot
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleScreenshotUpload(e)}
                  />
                </label>
                {screenshots.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {screenshots.map((s) => (
                      <span
                        key={s.key}
                        className="rounded-md bg-slate-100 px-2 py-1 text-xs text-ink-secondary"
                      >
                        {s.filename}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-secondary">
                Demo Walkthrough / Summary
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={bidSummary}
                onChange={(e) => setBidSummary(e.target.value)}
                placeholder="Explain what was built, how to test the live demo, and key metrics..."
                className="input-field"
              />
            </div>

            <button type="submit" className="btn-primary">
              Submit Blind Bid
            </button>
          </form>
        </section>
      )}

      {/* Flat Single-Column Chronological Bids List (oldest first) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-ink">
            Tenders & Live Deliveries ({bids.length})
          </h2>
          <span className="text-xs text-ink-muted">Single column · Chronologically oldest first</span>
        </div>

        {bids.length === 0 ? (
          <div className="card p-8 text-center text-sm text-ink-muted">
            No bids submitted yet.
          </div>
        ) : (
          <div className="space-y-4">
            {bids.map((bid) => (
              <div
                key={bid.id}
                className={`card p-5 space-y-3 ${
                  bid.status === 'won' ? 'border-emerald-300 ring-1 ring-emerald-200' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-ink">
                      {bid.bidderAlias}
                    </span>
                    {bid.isMine && (
                      <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                        You
                      </span>
                    )}
                    {bid.status === 'won' && (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        Winning Bid
                      </span>
                    )}
                    {bid.status === 'tipped' && (
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                        Tipped {formatCurrencyCents(bid.tipAmountCents)}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-ink-muted">
                    {new Date(bid.createdAt).toLocaleString()}
                  </span>
                </div>

                <p className="text-sm text-ink-secondary whitespace-pre-wrap">{bid.summary}</p>

                {bid.liveUrl && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setPendingExternalUrl(bid.liveUrl)}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open Live Demo: {bid.liveUrl}
                    </button>
                  </div>
                )}

                {bid.isMine && project.status === PROJECT_STATUSES.OPEN && !isDeadlinePassed && (
                  <div className="pt-2 border-t border-slate-100 space-y-3">
                    {editingBidId === bid.id ? (
                      <form onSubmit={(e) => void handleEditBidSubmit(e, bid.id)} className="space-y-2.5">
                        <input
                          type="url"
                          value={editLiveUrl}
                          onChange={(e) => setEditLiveUrl(e.target.value)}
                          placeholder="Live Demo URL"
                          className="input-field"
                        />
                        <textarea
                          rows={2}
                          required
                          minLength={5}
                          value={editSummary}
                          onChange={(e) => setEditSummary(e.target.value)}
                          className="input-field"
                        />
                        <div className="flex gap-2">
                          <button type="submit" className="btn-primary">Save Changes</button>
                          <button type="button" onClick={() => setEditingBidId(null)} className="btn-secondary">Cancel</button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBidId(bid.id);
                            setEditLiveUrl(bid.liveUrl ?? '');
                            setEditSummary(bid.summary);
                          }}
                          className="btn-secondary"
                        >
                          Edit Bid
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleWithdrawBid(bid.id)}
                          className="btn-danger"
                        >
                          Withdraw Bid
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {bid.screenshots.length > 0 && (
                  <div className="flex flex-wrap gap-3 pt-1">
                    {bid.screenshots.map((shot) => (
                      <a
                        key={shot.key}
                        href={getStorageUrl(shot.key)}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-lg border border-slate-200 hover:border-brand-400"
                      >
                        <img
                          src={getStorageUrl(shot.key)}
                          alt={shot.filename}
                          className="h-28 w-44 object-cover"
                        />
                      </a>
                    ))}
                  </div>
                )}

                {project.isProcurer && project.status === PROJECT_STATUSES.OPEN && (
                  <div className="pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => void handleAcceptBid(bid.id, bid.bidderAlias)}
                      className="btn-primary"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Purchase & Accept Deliverable ({formatCurrencyCents(project.rewardAmountCents, project.currency)})
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Anonymous Q&A Communication Thread */}
      <section className="card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-ink-secondary" />
            Project Clarification Thread
          </h2>
          <span className="text-xs text-ink-muted">Bidders appear as anonymized Bidder-XXXX</span>
        </div>

        <div className="space-y-3">
          {comments.length === 0 ? (
            <p className="text-sm text-ink-muted">No comments yet.</p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`font-mono font-semibold ${
                      c.isProcurer ? 'text-brand-700' : 'text-ink'
                    }`}
                  >
                    {c.authorLabel}
                  </span>
                  <span className="text-ink-muted">{new Date(c.createdAt).toLocaleString()}</span>
                </div>
                <p className="mt-1.5 text-sm text-ink whitespace-pre-wrap">{c.body}</p>
              </div>
            ))
          )}
        </div>

        {user &&
          project.status !== PROJECT_STATUSES.DRAFT &&
          project.status !== PROJECT_STATUSES.TERMINATED && (
            <form onSubmit={handleCommentSubmit} className="flex gap-2 pt-2">
              <input
                type="text"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Ask a clarification question or respond..."
                className="input-field flex-1"
              />
              <button type="submit" className="btn-primary">
                <Send className="h-4 w-4" />
                Post
              </button>
            </form>
          )}
      </section>

      {/* Null Acceptance Modal [p2] */}
      {showNullModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleNullAcceptance}
            className="card w-full max-w-lg p-6 space-y-4 bg-white"
          >
            <h3 className="text-lg font-bold text-ink">Null Acceptance (Accept None)</h3>
            <p className="text-sm text-ink-secondary">
              {bids.length === 0
                ? 'There are no bids. Closing this project requires zero payment.'
                : 'None of the deliverables were satisfactory. Optionally tip selected bidders (85% goes to their virtual balance), or leave all at $0.'}
            </p>

            {bids.length > 0 && (
              <div className="max-h-60 overflow-y-auto space-y-2.5 border-y border-slate-200 py-3">
                {bids.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-3">
                    <span className="font-mono text-sm font-medium text-ink">{b.bidderAlias}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-ink-muted">$</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={tipAmounts[b.id] ?? ''}
                        onChange={(e) =>
                          setTipAmounts((prev) => ({ ...prev, [b.id]: e.target.value }))
                        }
                        className="input-field w-28 font-mono"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNullModal(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Confirm Null Acceptance
              </button>
            </div>
          </form>
        </div>
      )}

      {/* External Live URL Safety Warning Modal */}
      {pendingExternalUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="card w-full max-w-md p-6 space-y-4 bg-white">
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-lg font-bold text-ink">External Demo Link Warning</h3>
            </div>
            <p className="text-sm text-ink-secondary">
              You are leaving SolveMarket to open a third-party URL hosted by an anonymous bidder.
              Never enter your SolveMarket password or sensitive credentials on external demos.
            </p>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 font-mono text-xs break-all text-ink">
              {pendingExternalUrl}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingExternalUrl(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <a
                href={pendingExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalUrl(null)}
                className="btn-primary"
              >
                Proceed to Demo
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Open Dispute Modal [DIS1] */}
      {showDisputeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form onSubmit={handleOpenDispute} className="card w-full max-w-lg p-6 space-y-4 bg-white">
            <h3 className="text-lg font-bold text-ink">Open Dispute</h3>
            <p className="text-sm text-ink-secondary">
              Explain why the final deliverable does not match the live demo URL. A private Dispute
              page will be created for you and the winning bidder.
            </p>
            <textarea
              rows={4}
              required
              minLength={10}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Describe the discrepancy or missing functionality..."
              className="input-field"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDisputeModal(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-danger">
                Start Dispute Process
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
