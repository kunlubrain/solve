import { PROJECT_STATUSES } from '@solve/shared';

const STATUS_STYLES: Record<string, { label: string; classes: string }> = {
  [PROJECT_STATUSES.DRAFT]: {
    label: 'Draft',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  [PROJECT_STATUSES.OPEN]: {
    label: 'Open for Bids',
    classes: 'bg-brand-50 text-brand-700 border-brand-200',
  },
  [PROJECT_STATUSES.PENDING_DELIVERY]: {
    label: 'Awaiting Delivery',
    classes: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  [PROJECT_STATUSES.DELIVERED]: {
    label: 'Delivered (48h Review)',
    classes: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  [PROJECT_STATUSES.ACCEPTED]: {
    label: 'Accepted',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  [PROJECT_STATUSES.DISPUTE]: {
    label: 'Dispute',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  [PROJECT_STATUSES.TERMINATED]: {
    label: 'Terminated',
    classes: 'bg-slate-100 text-slate-500 border-slate-200',
  },
  [PROJECT_STATUSES.CLOSED_NO_WINNER]: {
    label: 'Closed (No Winner)',
    classes: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  [PROJECT_STATUSES.REFUNDED]: {
    label: 'Refunded',
    classes: 'bg-purple-50 text-purple-700 border-purple-200',
  },
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? {
    label: status,
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.classes}`}
    >
      {style.label}
    </span>
  );
}
