import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

export function InvitePage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { refreshHouseholds, setActiveHouseholdId } = useAuth();
  const [status, setStatus] = useState<'joining' | 'error'>('joining');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    let active = true;

    (async () => {
      const { data, error: rpcError } = await supabase.rpc('accept_household_invite', {
        invite_code: code,
      });

      if (!active) return;

      if (rpcError || !data) {
        setStatus('error');
        setError(rpcError?.message ?? 'Invalid or expired invite code.');
        return;
      }

      await refreshHouseholds();
      setActiveHouseholdId(data as string);
      navigate('/', { replace: true });
    })();

    return () => {
      active = false;
    };
  }, [code, navigate, refreshHouseholds, setActiveHouseholdId]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sky-100 text-sky-700">
          <Users className="h-6 w-6" />
        </div>
        {status === 'joining' ? (
          <>
            <h1 className="text-lg font-bold text-slate-900">Joining household…</h1>
            <p className="mt-1 text-sm text-slate-500">Verifying invite code {code}</p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-bold text-rose-800">Could not join household</h1>
            <p className="mt-1 text-sm text-slate-600">{error}</p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Back to Overview
            </button>
          </>
        )}
      </div>
    </div>
  );
}
