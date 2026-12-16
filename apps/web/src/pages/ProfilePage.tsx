import { useEffect, useState } from 'react';
import { AlertCircle, Briefcase, Trophy } from 'lucide-react';
import { formatCurrencyCents, SKILL_CATEGORIES } from '@solve/shared';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

interface ProfileSummary {
  procurerStats: {
    totalProjects: number;
    openProjects: number;
    acceptedProjects: number;
    totalPrizePaidCents: number;
    disputesLostCount: number;
  };
  bidderStats: {
    projectsParticipated: number;
    projectsWon: number;
    totalPrizeWonCents: number;
    tippedCount: number;
    disputesCount: number;
    virtualBalanceCents: number;
  };
}

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [summary, setSummary] = useState<ProfileSummary | null>(null);
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [skills, setSkills] = useState<string[]>(user?.skills ?? []);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiRequest<ProfileSummary>('/auth/profile/summary').then(setSummary);
  }, []);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setBio(user.bio ?? '');
      setSkills(user.skills ?? []);
    }
  }, [user]);

  const toggleSkill = (skill: string) => {
    setSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await apiRequest('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ displayName, bio: bio || null, skills }),
    });
    await refreshUser();
    setSaved(true);
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Profile</h1>
        <p className="text-sm text-ink-secondary">
          Your Procurer & Bidder reputation, stats, and account settings.
        </p>
      </div>

      {summary && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Briefcase className="h-4 w-4 text-brand-600" />
              Procurer Profile
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs text-ink-muted">Total CFBs</div>
                <div className="font-mono text-xl font-bold text-ink">
                  {summary.procurerStats.totalProjects}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Open CFBs</div>
                <div className="font-mono text-xl font-bold text-ink">
                  {summary.procurerStats.openProjects}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Accepted</div>
                <div className="font-mono text-xl font-bold text-emerald-700">
                  {summary.procurerStats.acceptedProjects}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Total Prize Paid</div>
                <div className="font-mono text-xl font-bold text-ink">
                  {formatCurrencyCents(summary.procurerStats.totalPrizePaidCents)}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Disputes Lost</div>
                <div className="font-mono text-xl font-bold text-rose-700">
                  {summary.procurerStats.disputesLostCount}
                </div>
              </div>
            </div>
          </div>

          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Trophy className="h-4 w-4 text-amber-600" />
              Bidder Profile
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs text-ink-muted">Projects Participated</div>
                <div className="font-mono text-xl font-bold text-ink">
                  {summary.bidderStats.projectsParticipated}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Projects Won</div>
                <div className="font-mono text-xl font-bold text-amber-700">
                  {summary.bidderStats.projectsWon}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Total Prize Won</div>
                <div className="font-mono text-xl font-bold text-emerald-700">
                  {formatCurrencyCents(summary.bidderStats.totalPrizeWonCents)}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                  Disputes
                </div>
                <div className="font-mono text-xl font-bold text-rose-700">
                  {summary.bidderStats.disputesCount}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="card p-6 space-y-4">
        <h2 className="text-base font-semibold text-ink">Account Details</h2>
        {saved && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            Profile updated.
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-secondary">Display Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-secondary">Email</label>
            <input type="text" disabled value={user.email} className="input-field bg-slate-50" />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-secondary">Bio</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="input-field"
          />
        </div>
        <div>
          <label className="mb-2 block text-xs font-medium text-ink-secondary">
            Seller / Bidder Skill Set
          </label>
          <div className="flex flex-wrap gap-2">
            {SKILL_CATEGORIES.map((skill) => {
              const selected = skills.includes(skill);
              return (
                <button
                  key={skill}
                  type="button"
                  onClick={() => toggleSkill(skill)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-slate-200 bg-white text-ink-secondary hover:bg-slate-50'
                  }`}
                >
                  {selected ? '✓ ' : '+ '}
                  {skill}
                </button>
              );
            })}
          </div>
        </div>
        <button type="submit" className="btn-primary">
          Save Profile
        </button>
      </form>
    </div>
  );
}
