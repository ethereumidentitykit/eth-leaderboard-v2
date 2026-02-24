import { useState } from 'react';
import { useSiwe } from '../hooks/useSiwe';
import styles from '../styles/SubmitHandle.module.css';

export default function SubmitHandle() {
  const { isSignedIn, isWalletConnected, signIn, isLoading: siweLoading } = useSiwe();
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ status: string; message: string; remaining?: number } | null>(null);

  if (!isWalletConnected) return null;

  if (!isSignedIn) {
    return (
      <div className={styles.wrapper}>
        <button className={styles.signInBtn} onClick={signIn} disabled={siweLoading}>
          {siweLoading ? 'Signing in...' : 'Sign in to submit handles'}
        </button>
      </div>
    );
  }

  const submit = async () => {
    if (!handle.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: handle.trim() }),
      });
      const data = await res.json();
      setResult(data);
      if (data.status === 'added') setHandle('');
    } catch {
      setResult({ status: 'error', message: 'Something went wrong' });
    }
    setLoading(false);
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.inputRow}>
        <span className={styles.at}>@</span>
        <input
          className={styles.input}
          type="text"
          placeholder="twitter handle"
          value={handle}
          onChange={(e) => setHandle(e.target.value.replace(/^@/, ''))}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          maxLength={15}
          disabled={loading}
        />
        <button className={styles.submitBtn} onClick={submit} disabled={loading || !handle.trim()}>
          {loading ? 'Checking...' : 'Submit'}
        </button>
      </div>
      {result && (
        <div className={`${styles.result} ${styles[`result--${result.status}`]}`}>
          <span>{result.message}</span>
          {result.remaining !== undefined && (
            <span className={styles.remaining}>{result.remaining} submissions remaining today</span>
          )}
        </div>
      )}
    </div>
  );
}
