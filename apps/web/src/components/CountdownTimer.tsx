import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

function formatRemaining(targetMs: number, nowMs: number): { expired: boolean; text: string } {
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { expired: true, text: 'Expired' };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days > 0) {
    return { expired: false, text: `${days}d ${hours}h ${mins}m` };
  }
  return { expired: false, text: `${hours}h ${mins}m ${secs}s` };
}

export function CountdownTimer({
  targetIso,
  label,
}: {
  targetIso: string;
  label: string;
}) {
  const targetMs = new Date(targetIso).getTime();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { expired, text } = formatRemaining(targetMs, nowMs);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium font-mono ${
        expired
          ? 'border-rose-200 bg-rose-50 text-rose-700'
          : 'border-amber-200 bg-amber-50 text-amber-800'
      }`}
      title={new Date(targetIso).toLocaleString()}
    >
      <Clock className="h-3 w-3" />
      <span>
        {label}: {text}
      </span>
    </span>
  );
}
