import { Archive, Box, Refrigerator, Snowflake, UtensilsCrossed } from 'lucide-react';
import type { StorageAreaType } from '../../types/database';

const AREA_META: Record<
  StorageAreaType,
  { icon: typeof Refrigerator; bg: string; text: string; label: string }
> = {
  fridge: {
    icon: Refrigerator,
    bg: 'bg-sky-100',
    text: 'text-sky-700',
    label: 'Fridge',
  },
  freezer: {
    icon: Snowflake,
    bg: 'bg-indigo-100',
    text: 'text-indigo-700',
    label: 'Freezer',
  },
  cupboard: {
    icon: Archive,
    bg: 'bg-amber-100',
    text: 'text-amber-700',
    label: 'Cupboard',
  },
  pantry: {
    icon: UtensilsCrossed,
    bg: 'bg-emerald-100',
    text: 'text-emerald-700',
    label: 'Pantry',
  },
  other: {
    icon: Box,
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    label: 'Other',
  },
};

export function StorageAreaIcon({
  type,
  className = 'h-5 w-5',
}: {
  type: StorageAreaType;
  className?: string;
}) {
  const meta = AREA_META[type] ?? AREA_META.other;
  const Icon = meta.icon;
  return (
    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.bg} ${meta.text}`}>
      <Icon className={className} />
    </div>
  );
}

export function getStorageAreaLabel(type: StorageAreaType): string {
  return (AREA_META[type] ?? AREA_META.other).label;
}
