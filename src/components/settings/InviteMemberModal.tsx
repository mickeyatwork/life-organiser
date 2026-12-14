import { useState, type FormEvent } from 'react';
import { Check, Copy, Share2, UserPlus, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { hasAnySharedFeature } from '../../lib/permissions';
import {
  EMPTY_FEATURE_PERMISSIONS,
  type FeatureAccessLevel,
  type FeatureKey,
  type FeaturePermissions,
} from '../../types/database';

interface InviteMemberModalProps {
  householdId: string;
  householdName: string;
  userId: string;
  onClose: () => void;
}

const FEATURES: { key: FeatureKey; label: string; description: string }[] = [
  { key: 'inventory', label: 'Inventory', description: 'Storage areas, items & presets' },
  { key: 'shopping', label: 'Shopping List', description: 'Shared shopping & restocking' },
  { key: 'todos', label: 'Shared To-Dos', description: 'Tasks explicitly marked as shared' },
  { key: 'recipes', label: 'Recipes', description: 'Shared recipes, ingredients & methods' },
  {
    key: 'reminders',
    label: 'Shared Reminders',
    description: 'Important renewals & dates marked as shared',
  },
];

const LEVELS: { value: FeatureAccessLevel; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
];

export function InviteMemberModal({
  householdId,
  householdName,
  userId,
  onClose,
}: InviteMemberModalProps) {
  const [label, setLabel] = useState('');
  const [permissions, setPermissions] = useState<FeaturePermissions>({
    ...EMPTY_FEATURE_PERMISSIONS,
  });
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const canGenerate = hasAnySharedFeature(permissions);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGenerate) {
      setError('Select at least one feature to share.');
      return;
    }
    setError(null);
    setCreating(true);
    const code = Math.random().toString(36).slice(2, 10).toUpperCase();
    const { error: insertError } = await supabase.from('household_invites').insert({
      code,
      household_id: householdId,
      created_by: userId,
      label: label.trim() || null,
      default_permissions: permissions,
    });
    setCreating(false);
    if (insertError) {
      setError(insertError.message);
    } else {
      setInviteCode(code);
    }
  };

  const baseUrl = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const inviteUrl = inviteCode ? `${window.location.origin}${baseUrl}invite/${inviteCode}` : '';

  const handleCopy = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
  };

  const handleNativeShare = async () => {
    if (!inviteUrl || typeof navigator.share !== 'function') return;
    try {
      await navigator.share({
        title: `Join "${householdName}" on Life Organiser`,
        text: `You've been invited to "${householdName}" on Life Organiser.`,
        url: inviteUrl,
      });
    } catch {
      // user cancelled share sheet
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Invite Member</h2>
              <p className="text-xs text-slate-500">Choose what to share from &quot;{householdName}&quot;</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}

        {!inviteCode ? (
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">
                Who is this invite for? <span className="text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Alex, Partner, Housemate"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-slate-900"
              />
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                What would you like to share?
              </p>
              {FEATURES.map((feat) => (
                <div
                  key={feat.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{feat.label}</p>
                    <p className="text-[11px] text-slate-500">{feat.description}</p>
                  </div>
                  <div className="flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5">
                    {LEVELS.map((lvl) => (
                      <button
                        key={lvl.value}
                        type="button"
                        onClick={() =>
                          setPermissions((prev) => ({ ...prev, [feat.key]: lvl.value }))
                        }
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          permissions[feat.key] === lvl.value
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canGenerate || creating}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                {creating ? 'Creating…' : 'Create Invite Link'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              Invite ready! Send this link or code — it expires in 7 days. You can adjust their
              permissions anytime from Settings.
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Invite Link</p>
              <div className="flex items-center gap-2 rounded-xl bg-slate-100 p-2.5">
                <code className="flex-1 truncate text-xs font-semibold text-slate-800">
                  {inviteUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Short code: <span className="font-mono font-semibold text-slate-800">{inviteCode}</span>
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
                >
                  <Share2 className="h-4 w-4" />
                  Share
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
