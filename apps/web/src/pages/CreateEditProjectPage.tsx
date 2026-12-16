import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Globe, Lock, Paperclip, Send, Save, Trash2 } from 'lucide-react';
import {
  APP_CONFIG,
  DEFAULT_PROJECT_CATEGORY,
  getProjectClassInfo,
  PROJECT_VISIBILITIES,
  SKILL_CATEGORIES,
} from '@solve/shared';
import { apiRequest, uploadFile } from '../lib/api';

interface Attachment {
  key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

export function CreateEditProjectPage() {
  const { id } = useParams();
  const isEditing = Boolean(id);
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('');
  const [rewardAmountDollars, setRewardAmountDollars] = useState('2500');
  const [visibility, setVisibility] = useState<string>(PROJECT_VISIBILITIES.MEMBERS_ONLY);
  const [category, setCategory] = useState<string>(DEFAULT_PROJECT_CATEGORY);
  const [submissionDeadline, setSubmissionDeadline] = useState('');
  const [hasEvalScript, setHasEvalScript] = useState(false);
  const [evalDescription, setEvalDescription] = useState('');
  const [targetGitRepo, setTargetGitRepo] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    apiRequest<{
      project: {
        title: string;
        description: string;
        acceptanceCriteria: string;
        rewardAmountCents: number;
        visibility: string;
        hasEvalScript: boolean;
        evalDescription: string | null;
        targetGitRepo: string | null;
        attachments: Attachment[];
      };
    }>(`/projects/${id}`)
      .then((res) => {
        const p = res.project;
        setTitle(p.title);
        setDescription(p.description);
        setAcceptanceCriteria(p.acceptanceCriteria);
        setRewardAmountDollars(String(p.rewardAmountCents / 100));
        setVisibility(p.visibility ?? PROJECT_VISIBILITIES.MEMBERS_ONLY);
        setHasEvalScript(p.hasEvalScript);
        setEvalDescription(p.evalDescription ?? '');
        setTargetGitRepo(p.targetGitRepo ?? '');
        setAttachments(p.attachments ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load draft'));
  }, [id]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadFile(file);
      setAttachments((prev) => [...prev, uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const saveDraft = async (): Promise<string> => {
    const payload = {
      title,
      description,
      acceptanceCriteria,
      rewardAmountDollars: Number(rewardAmountDollars),
      visibility,
      category,
      submissionDeadline: submissionDeadline ? new Date(submissionDeadline).toISOString() : null,
      hasEvalScript,
      evalDescription: evalDescription || null,
      targetGitRepo: targetGitRepo || null,
      attachments,
    };

    if (isEditing && id) {
      await apiRequest(`/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      return id;
    }

    const res = await apiRequest<{ project: { id: string } }>('/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.project.id;
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const projectId = await saveDraft();
      navigate(`/projects/${projectId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setSaving(true);
    setError(null);
    try {
      const projectId = await saveDraft();
      await apiRequest(`/projects/${projectId}/publish`, {
        method: 'POST',
        body: JSON.stringify({ visibility }),
      });
      navigate(`/projects/${projectId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">
          {isEditing ? 'Edit Draft Call for Bid' : 'Create Call for Bid (CFB)'}
        </h1>
        <p className="text-sm text-ink-secondary">
          Provide a complete work package (specs, datasets, acceptance criteria) so Bidders can deliver a working solution independently.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSaveDraft} className="card p-6 space-y-5">
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-secondary">Project Title</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Build Real-Time Telemetry Anomaly Detector & Dashboard"
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-ink-secondary">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="input-field"
          >
            {SKILL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-ink-secondary">
            Reward Amount (USD — must be &gt; ${APP_CONFIG.MIN_PROJECT_REWARD_DOLLARS})
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="number"
              required
              min={APP_CONFIG.MIN_PROJECT_REWARD_DOLLARS + 1}
              step="0.01"
              value={rewardAmountDollars}
              onChange={(e) => setRewardAmountDollars(e.target.value)}
              className="input-field font-mono flex-1 min-w-[200px]"
            />
            {Number(rewardAmountDollars) > APP_CONFIG.MIN_PROJECT_REWARD_DOLLARS && (() => {
              const info = getProjectClassInfo(Math.round(Number(rewardAmountDollars) * 100));
              return (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-ink">
                  <span className="text-base">{info.emoji}</span>
                  <span>{info.label}</span>
                </span>
              );
            })()}
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Winning bidder receives 85% directly into their virtual balance upon deliverable confirmation.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Visibility on Publish
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label
              className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm ${
                visibility === PROJECT_VISIBILITIES.MEMBERS_ONLY
                  ? 'border-brand-500 bg-brand-50/50'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <input
                type="radio"
                checked={visibility === PROJECT_VISIBILITIES.MEMBERS_ONLY}
                onChange={() => setVisibility(PROJECT_VISIBILITIES.MEMBERS_ONLY)}
                className="mt-0.5"
              />
              <div>
                <div className="font-medium text-ink flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-ink-secondary" />
                  Only for Members (Default)
                </div>
                <p className="text-xs text-ink-muted">Only registered bidders can view this CFB.</p>
              </div>
            </label>

            <label
              className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm ${
                visibility === PROJECT_VISIBILITIES.PUBLIC
                  ? 'border-brand-500 bg-brand-50/50'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <input
                type="radio"
                checked={visibility === PROJECT_VISIBILITIES.PUBLIC}
                onChange={() => setVisibility(PROJECT_VISIBILITIES.PUBLIC)}
                className="mt-0.5"
              />
              <div>
                <div className="font-medium text-ink flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5 text-emerald-600" />
                  Public (SEO Indexed)
                </div>
                <p className="text-xs text-ink-muted">
                  Visible to everyone on the internet &amp; indexed by search engines.
                </p>
              </div>
            </label>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-ink-secondary">
            Work Package Description
          </label>
          <textarea
            rows={5}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the problem, architecture expectations, input data format, and final deliverable..."
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-ink-secondary">
            Acceptance Criteria
          </label>
          <textarea
            rows={3}
            required
            value={acceptanceCriteria}
            onChange={(e) => setAcceptanceCriteria(e.target.value)}
            placeholder="Objective criteria used to verify the live demo and final package..."
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-ink-secondary">
            Optional Submission Deadline
          </label>
          <input
            type="datetime-local"
            value={submissionDeadline}
            onChange={(e) => setSubmissionDeadline(e.target.value)}
            className="input-field"
          />
          <p className="mt-1 text-xs text-ink-muted">
            Bidders cannot submit or edit bids after this deadline.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={hasEvalScript}
              onChange={(e) => setHasEvalScript(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600"
            />
            Attachments include an auto-evaluation script (e.g. for ML model scoring)
          </label>
          {hasEvalScript && (
            <textarea
              rows={2}
              value={evalDescription}
              onChange={(e) => setEvalDescription(e.target.value)}
              placeholder="Explain how the eval script runs and what metric threshold is expected..."
              className="input-field bg-white"
            />
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-ink-secondary">
            Target Git Repository (Optional, for final delivery push)
          </label>
          <input
            type="text"
            value={targetGitRepo}
            onChange={(e) => setTargetGitRepo(e.target.value)}
            placeholder="https://github.com/your-org/target-repo"
            className="input-field"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-ink-secondary">
            Attachments (Datasets, Specs, Eval Scripts)
          </label>
          <div className="flex items-center gap-3">
            <label className="btn-secondary cursor-pointer">
              <Paperclip className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Attach File'}
              <input type="file" className="hidden" onChange={(e) => void handleFileUpload(e)} />
            </label>
          </div>
          {attachments.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {attachments.map((att) => (
                <li key={att.key} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span className="truncate font-medium text-ink">{att.filename}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.key !== att.key))}
                    className="text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button type="submit" disabled={saving} className="btn-secondary">
            <Save className="h-4 w-4" />
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handlePublish()}
            className="btn-primary"
          >
            <Send className="h-4 w-4" />
            Publish CFB
          </button>
        </div>
      </form>
    </div>
  );
}
