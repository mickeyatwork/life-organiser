import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  Download,
  KeyRound,
  LayoutGrid,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getEffectivePermissions } from '../../lib/permissions';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { InviteMemberModal } from '../../components/settings/InviteMemberModal';
import type {
  FeatureAccessLevel,
  FeatureKey,
  FeaturePermissions,
  HouseholdMember,
  NavTabKey,
} from '../../types/database';

const TAB_OPTIONS: { key: Exclude<NavTabKey, 'overview'>; label: string; description: string }[] = [
  { key: 'inventory', label: 'Inventory', description: 'Fridges, freezers, and cupboards' },
  { key: 'shopping', label: 'Shopping List', description: 'Groceries linked to low-stock items' },
  { key: 'recipes', label: 'Recipes', description: 'Saved meals, ingredients & cooking methods' },
  { key: 'todos', label: 'To-Do List', description: 'Immediate and long-term tasks' },
  {
    key: 'reminders',
    label: 'Important Reminders',
    description: 'Renewals, contracts, and key check-by dates',
  },
];

const FEATURE_LABELS: { key: FeatureKey; label: string }[] = [
  { key: 'inventory', label: 'Inventory' },
  { key: 'shopping', label: 'Shopping' },
  { key: 'recipes', label: 'Recipes' },
  { key: 'todos', label: 'Shared To-Dos' },
  { key: 'reminders', label: 'Shared Reminders' },
];

export function SettingsPage() {
  const {
    user,
    profile,
    preferences,
    households,
    memberships,
    activeHousehold,
    activePermissions,
    isOwner,
    setActiveHouseholdId,
    refreshHouseholds,
    updatePreferences,
    updateProfileName,
    updateEmail,
    updatePassword,
    signOut,
  } = useAuth();
  const { syncStatus, pendingCount, lastSyncError, syncNow } = useData();
  const { canInstall, isInstalled, platform, promptInstall } = usePwaInstall();
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );

  // User Profile & Account
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [emailInput, setEmailInput] = useState(user?.email ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Household / Space Sharing
  const [householdName, setHouseholdName] = useState(activeHousehold?.name ?? '');
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    setDisplayName(profile?.display_name ?? '');
  }, [profile?.display_name]);

  useEffect(() => {
    setEmailInput(user?.email ?? '');
  }, [user?.email]);

  const loadMembers = useCallback(async () => {
    if (!activeHousehold || !navigator.onLine) return;
    const { data } = await supabase
      .from('household_members')
      .select('household_id, user_id, role, permissions, joined_at, profiles(display_name, avatar_url)')
      .eq('household_id', activeHousehold.id)
      .order('role', { ascending: false });
    if (data) setMembers(data as unknown as HouseholdMember[]);
  }, [activeHousehold]);

  useEffect(() => {
    setHouseholdName(activeHousehold?.name ?? '');
    void loadMembers();
  }, [activeHousehold, loadMembers]);

  const handleToggleTab = async (key: Exclude<NavTabKey, 'overview'>) => {
    const currentlyVisible = preferences.visibleTabs[key];
    const activeFeatureCount = TAB_OPTIONS.filter((t) => preferences.visibleTabs[t.key]).length;
    if (currentlyVisible && activeFeatureCount <= 1) {
      setFeedback({ type: 'error', text: 'At least one feature tab must stay enabled.' });
      return;
    }
    setFeedback(null);
    await updatePreferences({
      visibleTabs: {
        ...preferences.visibleTabs,
        [key]: !currentlyVisible,
      },
    });
  };

  const handleToggleNotifications = async () => {
    if (notifPermission === 'unsupported') {
      setFeedback({ type: 'error', text: 'Browser notifications are not supported on this device.' });
      return;
    }

    if (!preferences.notificationsEnabled) {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
        setNotifPermission(perm);
      }
      if (perm !== 'granted') {
        setFeedback({
          type: 'error',
          text: 'Notification permission was blocked. Enable it in your browser site settings.',
        });
        return;
      }
      await updatePreferences({ notificationsEnabled: true });
      setFeedback({ type: 'success', text: 'Task reminder notifications enabled.' });
    } else {
      await updatePreferences({ notificationsEnabled: false });
      setFeedback({ type: 'success', text: 'Task reminder notifications paused.' });
    }
  };

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    const res = await updateProfileName(displayName);
    setFeedback(
      res.error
        ? { type: 'error', text: res.error }
        : { type: 'success', text: 'Display name updated.' },
    );
  };

  const handleSaveEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (emailInput.trim() === user?.email) return;
    const res = await updateEmail(emailInput);
    setFeedback(
      res.error
        ? { type: 'error', text: res.error }
        : {
            type: 'success',
            text: 'Confirmation link sent to your new email address. Check your inbox to complete the change.',
          },
    );
  };

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'Passwords do not match.' });
      return;
    }
    const res = await updatePassword(newPassword);
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    } else {
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: 'Password updated successfully.' });
    }
  };

  const handleRenameHousehold = async () => {
    if (!activeHousehold || !householdName.trim()) return;
    const { error } = await supabase
      .from('households')
      .update({ name: householdName.trim() })
      .eq('id', activeHousehold.id);
    if (!error) {
      await refreshHouseholds();
      setFeedback({ type: 'success', text: 'Space name updated.' });
    }
  };

  const handleUpdateMemberPermission = async (
    member: HouseholdMember,
    feature: FeatureKey,
    level: FeatureAccessLevel,
  ) => {
    if (!activeHousehold || !isOwner) return;
    const current = getEffectivePermissions(member.role, member.permissions);
    const nextPermissions: FeaturePermissions = { ...current, [feature]: level };

    setMembers((prev) =>
      prev.map((m) => (m.user_id === member.user_id ? { ...m, permissions: nextPermissions } : m)),
    );

    const { error } = await supabase
      .from('household_members')
      .update({ permissions: nextPermissions })
      .eq('household_id', activeHousehold.id)
      .eq('user_id', member.user_id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
      await loadMembers();
    } else {
      setFeedback({ type: 'success', text: 'Member permissions updated.' });
    }
  };

  const handleRemoveMember = async (member: HouseholdMember) => {
    if (!activeHousehold) return;
    const name = member.profiles?.display_name || 'this member';
    if (!window.confirm(`Remove ${name} from "${activeHousehold.name}"?`)) return;

    const { error } = await supabase
      .from('household_members')
      .delete()
      .eq('household_id', activeHousehold.id)
      .eq('user_id', member.user_id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      setMembers((prev) => prev.filter((m) => m.user_id !== member.user_id));
      setFeedback({ type: 'success', text: `Removed ${name}.` });
    }
  };

  const handleLeaveSpace = async () => {
    if (!activeHousehold || !user || isOwner) return;
    if (!window.confirm(`Leave "${activeHousehold.name}"?`)) return;

    const { error } = await supabase
      .from('household_members')
      .delete()
      .eq('household_id', activeHousehold.id)
      .eq('user_id', user.id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else {
      await refreshHouseholds();
      setFeedback({ type: 'success', text: `Left "${activeHousehold.name}".` });
    }
  };

  const handleJoinByCode = async () => {
    const trimmed = joinCode.trim();
    if (!trimmed) return;
    const code = trimmed.includes('/invite/') ? trimmed.split('/invite/').pop()! : trimmed;
    const { data, error } = await supabase.rpc('accept_household_invite', {
      invite_code: code,
    });
    if (error) {
      setFeedback({ type: 'error', text: error.message });
    } else if (data) {
      await refreshHouseholds();
      setActiveHouseholdId(data as string);
      setJoinCode('');
      setFeedback({ type: 'success', text: 'Joined shared space!' });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">Display preferences, profile, sharing &amp; sync</p>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Install App */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">Install App</h2>
              {isInstalled ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  Installed
                </span>
              ) : canInstall ? (
                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                  Ready
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-500">
              {isInstalled
                ? 'Life Organiser is installed on this device for quick offline access.'
                : 'Add Life Organiser to your phone home screen or desktop for offline access.'}
            </p>
          </div>
          {!isInstalled && (
            <button
              type="button"
              onClick={async () => {
                const outcome = await promptInstall();
                if (outcome === 'unavailable') {
                  setShowInstallHelp(true);
                } else if (outcome === 'accepted') {
                  setShowInstallHelp(false);
                  setFeedback({ type: 'success', text: 'Life Organiser installed!' });
                }
              }}
              className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
            >
              <Download className="h-4 w-4" />
              Install App
            </button>
          )}
        </div>

        {!isInstalled && showInstallHelp && (
          <div className="space-y-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3 text-xs text-sky-950">
            {platform === 'ios' ? (
              <>
                <p className="font-semibold">
                  iOS blocks automatic install prompts — finish in 2 taps:
                </p>
                <ol className="list-decimal space-y-1 pl-4 text-sky-900">
                  <li>
                    Tap the <strong>Share</strong> button (square with an arrow) in Safari or Chrome.
                  </li>
                  <li>
                    Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
                  </li>
                </ol>
              </>
            ) : platform === 'android' ? (
              <>
                <p className="font-semibold">
                  Browser hasn&apos;t offered a direct prompt yet — install via menu:
                </p>
                <ol className="list-decimal space-y-1 pl-4 text-sky-900">
                  <li>
                    Open your browser menu (<strong>⋮</strong> in the top-right corner).
                  </li>
                  <li>
                    Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </li>
                </ol>
              </>
            ) : (
              <>
                <p className="font-semibold">Install on Desktop:</p>
                <p className="text-sky-900">
                  In Chrome or Edge, click the <strong>Install</strong> icon on the right side of the
                  address bar (or browser menu → <strong>Save and share → Install</strong>). In Safari
                  on Mac, choose <strong>File → Add to Dock</strong>.
                </p>
              </>
            )}
          </div>
        )}
      </section>

      {/* Display Options */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <LayoutGrid className="h-5 w-5 text-slate-600" />
          <h2>Display Options</h2>
        </div>
        <p className="text-xs text-slate-500">
          Choose which sections appear in your top navigation bar.
        </p>

        <div className="divide-y divide-slate-100">
          {TAB_OPTIONS.map((opt) => {
            const enabled = preferences.visibleTabs[opt.key];
            return (
              <div
                key={opt.key}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{opt.label}</p>
                  <p className="text-xs text-slate-500">{opt.description}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => void handleToggleTab(opt.key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition ${
                    enabled ? 'bg-slate-900' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow-xs transition ${
                      enabled ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex items-start gap-2.5">
            <Bell className="mt-0.5 h-4 w-4 text-slate-600" />
            <div>
              <p className="text-sm font-medium text-slate-900">Reminder Notifications</p>
              <p className="text-xs text-slate-500">
                Browser alerts for due tasks and important reminders while the app is open (status:{' '}
                <span className="font-medium capitalize">{notifPermission}</span>)
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.notificationsEnabled}
            onClick={() => void handleToggleNotifications()}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition ${
              preferences.notificationsEnabled ? 'bg-sky-600' : 'bg-slate-200'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow-xs transition ${
                preferences.notificationsEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Profile & Account */}
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <User className="h-5 w-5 text-slate-600" />
          <h2>Profile &amp; Account</h2>
        </div>

        <form onSubmit={handleSaveName} className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-500">Display Name</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Update
            </button>
          </div>
        </form>

        <form onSubmit={handleSaveEmail} className="space-y-1.5 border-t border-slate-100 pt-4">
          <label className="block text-xs font-medium text-slate-500">Email Address</label>
          <div className="flex gap-2">
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Change
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Supabase will email a confirmation link before switching your login email.
          </p>
        </form>

        <form onSubmit={handleSavePassword} className="space-y-3 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <KeyRound className="h-3.5 w-3.5" />
            <span>Change Password</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="password"
              minLength={6}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 6 chars)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              minLength={6}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Update Password
          </button>
        </form>
      </section>

      {/* Shared Spaces & Permissions */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Users className="h-5 w-5 text-slate-600" />
            <h2>Sharing &amp; Permissions</h2>
          </div>
          {isOwner && activeHousehold && user && (
            <button
              type="button"
              onClick={() => setShowInviteModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Invite Member
            </button>
          )}
        </div>

        {households.length > 1 && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Active Space</label>
            <select
              value={activeHousehold?.id ?? ''}
              onChange={(e) => setActiveHouseholdId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              {households.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({memberships[h.id]?.role === 'member' ? 'Shared with you' : 'Owner'})
                </option>
              ))}
            </select>
          </div>
        )}

        {isOwner ? (
          <div className="flex gap-2">
            <input
              type="text"
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              placeholder="Space name"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => void handleRenameHousehold()}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Rename
            </button>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-sky-950">
                <Shield className="h-4 w-4 text-sky-700" />
                <span>Your access in &quot;{activeHousehold?.name}&quot;</span>
              </div>
              <button
                type="button"
                onClick={() => void handleLeaveSpace()}
                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              >
                Leave Space
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {FEATURE_LABELS.map((f) => (
                <span
                  key={f.key}
                  className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-2xs"
                >
                  {f.label}:{' '}
                  <strong className="capitalize text-slate-900">{activePermissions[f.key]}</strong>
                </span>
              ))}
            </div>
          </div>
        )}

        {members.length > 0 && (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Members ({members.length})
            </p>
            <div className="space-y-2.5">
              {members.map((m) => {
                const eff = getEffectivePermissions(m.role, m.permissions);
                return (
                  <div
                    key={m.user_id}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {m.profiles?.display_name || 'Member'}
                          {m.user_id === user?.id ? ' (You)' : ''}
                        </span>
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-700">
                          {m.role}
                        </span>
                      </div>
                      {isOwner && m.role !== 'owner' && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveMember(m)}
                          aria-label="Remove member"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {isOwner && m.role !== 'owner' && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {FEATURE_LABELS.map((f) => (
                          <div key={f.key}>
                            <label className="mb-0.5 block text-[11px] font-medium text-slate-500">
                              {f.label}
                            </label>
                            <select
                              value={eff[f.key]}
                              onChange={(e) =>
                                void handleUpdateMemberPermission(
                                  m,
                                  f.key,
                                  e.target.value as FeatureAccessLevel,
                                )
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                            >
                              <option value="none">None</option>
                              <option value="view">View</option>
                              <option value="edit">Edit</option>
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="border-t border-slate-100 pt-4">
          <label className="mb-1 block text-xs font-medium text-slate-500">
            Join someone else&apos;s space with an invite code or link
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Paste invite code or link"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => void handleJoinByCode()}
              className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
            >
              Join
            </button>
          </div>
        </div>
      </section>

      {/* App & Offline Sync */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">App &amp; Offline Sync</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-800">
              Sync status: <span className="capitalize">{syncStatus}</span>
            </p>
            <p className="text-xs text-slate-500">
              {pendingCount} pending offline change{pendingCount === 1 ? '' : 's'}
            </p>
            {lastSyncError && (
              <p className="mt-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
                Last sync error: {lastSyncError}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void syncNow()}
            className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Sync Now
          </button>
        </div>
      </section>

      {/* Sign Out */}
      <section className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5">
        <div>
          <p className="text-sm font-medium text-slate-900">{user?.email}</p>
          <p className="text-xs text-slate-500">Signed in</p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </section>

      {showInviteModal && activeHousehold && user && (
        <InviteMemberModal
          householdId={activeHousehold.id}
          householdName={activeHousehold.name}
          userId={user.id}
          onClose={() => setShowInviteModal(false)}
        />
      )}
    </div>
  );
}
