import { useState } from 'react';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { useSiwe } from '../hooks/useSiwe';
import { apiUrl } from '../lib/api-client';
import filtersStyles from '../styles/Filters.module.css';

export default function SubmitHandle() {
  const { isSignedIn, isWalletConnected, signIn, isLoading: siweLoading } = useSiwe();
  const { openConnectModal } = useConnectModal();
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    status: string;
    message: string;
    remaining?: number;
  } | null>(null);

  if (!isWalletConnected || !isSignedIn) {
    const handleClick = () => {
      if (!isWalletConnected) {
        openConnectModal?.();
      } else {
        signIn();
      }
    };
    return (
      <button
        className={filtersStyles.submitSignIn}
        onClick={handleClick}
        disabled={siweLoading}
      >
        {siweLoading ? 'Signing...' : 'Sign in to add new profiles'}
      </button>
    );
  }

  const submit = async () => {
    if (!handle.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch(apiUrl('/api/submit'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: handle.trim() }),
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setResult({ status: 'error', message: data.error || 'Something went wrong' });
      } else {
        setResult(data);
        if (data.status === 'added' || data.status === 'added_outside') setHandle('');
      }
      setTimeout(() => setResult(null), 6000);
    } catch {
      setResult({ status: 'error', message: 'Network error — try again' });
      setTimeout(() => setResult(null), 6000);
    }
    setLoading(false);
  };

  return (
    <div className={filtersStyles.submitWrapper}>
      <div className={filtersStyles.submitPill}>
        <span className={filtersStyles.submitAt}>@</span>
        <input
          className={filtersStyles.submitInput}
          type="text"
          placeholder="Submit handle..."
          value={handle}
          onChange={(e) => setHandle(e.target.value.replace(/^@/, ''))}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          maxLength={15}
          disabled={loading}
        />
        <button
          className={filtersStyles.submitBtnAction}
          onClick={submit}
          disabled={loading || !handle.trim()}
        >
          {loading ? 'Checking...' : 'Submit'}
        </button>
      </div>
      {result && (
        <div
          className={`${filtersStyles.submitResult} ${
            result.status === 'added'
              ? filtersStyles.submitResultSuccess
              : result.status === 'already_exists'
              ? filtersStyles.submitResultInfo
              : result.status === 'error'
              ? filtersStyles.submitResultError
              : filtersStyles.submitResultWarn
          }`}
        >
          {result.message}
        </div>
      )}
    </div>
  );
}
