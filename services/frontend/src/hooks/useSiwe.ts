import { useCallback, useEffect, useRef, useState } from 'react';
import { Address } from 'viem';
import { createSiweMessage } from 'viem/siwe';
import { useAccount, useChainId, useSignMessage } from 'wagmi';
import { apiUrl } from '../lib/api-client';

interface SiweState {
  address: Address | null;
  isSignedIn: boolean;
  isLoading: boolean;
  error: string | null;
}

export function useSiwe() {
  const { address: connectedAddress, isConnected } = useAccount();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();

  const [state, setState] = useState<SiweState>({
    address: null,
    isSignedIn: false,
    isLoading: true,
    error: null,
  });

  const checkSession = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/siwe/session'), { credentials: 'include' });
      const data = await res.json();
      setState({
        address: data.address || null,
        isSignedIn: data.isLoggedIn || false,
        isLoading: false,
        error: null,
      });
    } catch {
      setState((prev) => ({ ...prev, isLoading: false }));
    }
  }, []);

  const signIn = useCallback(async () => {
    if (!isConnected || !connectedAddress) {
      setState((prev) => ({ ...prev, error: 'Connect your wallet first' }));
      return;
    }

    setState((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      const nonceRes = await fetch(apiUrl('/api/siwe/nonce'), { credentials: 'include' });
      const { nonce } = await nonceRes.json();

      const now = new Date();
      const message = createSiweMessage({
        address: connectedAddress,
        chainId,
        domain: window.location.host,
        nonce,
        uri: window.location.origin,
        version: '1',
        statement: 'Sign in to ETH Leaderboard.',
        issuedAt: now,
        expirationTime: new Date(now.getTime() + 10 * 60 * 1000),
      });

      let signature: string;
      try {
        signature = await signMessageAsync({ message });
      } catch {
        setState((prev) => ({ ...prev, isLoading: false, error: 'Signature rejected' }));
        return;
      }

      const verifyRes = await fetch(apiUrl('/api/siwe/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, signature }),
        credentials: 'include',
      });
      const data = await verifyRes.json();

      if (!data.ok) {
        setState((prev) => ({ ...prev, isLoading: false, error: data.error }));
        return;
      }

      setState({
        address: data.address,
        isSignedIn: true,
        isLoading: false,
        error: null,
      });
    } catch (err: any) {
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: err.message || 'Sign in failed',
      }));
    }
  }, [isConnected, connectedAddress, chainId, signMessageAsync]);

  const signOut = useCallback(async () => {
    await fetch(apiUrl('/api/siwe/session'), { method: 'DELETE', credentials: 'include' });
    setState({ address: null, isSignedIn: false, isLoading: false, error: null });
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const hasSeenWallet = useRef(false);
  const hasAutoSignedIn = useRef(false);

  useEffect(() => {
    if (isConnected) hasSeenWallet.current = true;
  }, [isConnected]);

  // Auto-trigger SIWE sign-in when wallet connects
  useEffect(() => {
    if (isConnected && !state.isSignedIn && !state.isLoading && !hasAutoSignedIn.current) {
      hasAutoSignedIn.current = true;
      signIn();
    }
    if (!isConnected) {
      hasAutoSignedIn.current = false;
    }
  }, [isConnected, state.isSignedIn, state.isLoading, signIn]);

  useEffect(() => {
    if (!state.isSignedIn) return;
    if (connectedAddress && state.address && connectedAddress.toLowerCase() !== state.address.toLowerCase()) {
      signOut();
    }
    if (!isConnected && hasSeenWallet.current) {
      signOut();
    }
  }, [isConnected, connectedAddress, state.isSignedIn, state.address, signOut]);

  return {
    ...state,
    isWalletConnected: isConnected,
    signIn,
    signOut,
  };
}
