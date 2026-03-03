import { SessionOptions } from 'iron-session';
import { Address } from 'viem';

export interface SiweSessionData {
  address?: Address;
  chainId?: number;
  nonce?: string;
  isLoggedIn: boolean;
  signedInAt?: number;
}

export const defaultSession: SiweSessionData = {
  isLoggedIn: false,
};

function getSessionPassword(): string {
  const secret = process.env.IRON_SESSION_SECRET;
  if (secret) {
    if (secret.length < 32)
      throw new Error('IRON_SESSION_SECRET must be at least 32 characters');
    return secret;
  }
  if (process.env.NODE_ENV === 'production')
    throw new Error('IRON_SESSION_SECRET is required in production');
  return 'complex_password_at_least_32_characters_long_for_dev';
}

export const sessionOptions: SessionOptions = {
  password: getSessionPassword(),
  cookieName: 'siwe-session',
  cookieOptions: {
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'lax' as const,
    domain: process.env.COOKIE_DOMAIN || undefined,
    maxAge: 60 * 60 * 24 * 7,
  },
};
