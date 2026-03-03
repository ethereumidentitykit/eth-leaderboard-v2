import { XUserProfile } from './client';

export function extractEns(text: string): string | null {
  try {
    const match = text.toLowerCase().match(/[^\s(｜|]+\.eth/i);
    if (!match) return null;
    return match[0].replace(/ξ/g, 'e');
  } catch {
    return null;
  }
}

export function profileExtractEns(profile: XUserProfile): string | null {
  return (
    extractEns(profile.name || '') ??
    extractEns(profile.description || '') ??
    extractEns(profile.location || '') ??
    null
  );
}

export function profileToDbRow(profile: XUserProfile) {
  return {
    id: profile.id,
    name: profile.name,
    handle: profile.username,
    description: profile.description || null,
    location: profile.location || null,
    followers: profile.public_metrics?.followers_count ?? 0,
    verified: profile.verified ?? false,
    avatar: profile.profile_image_url || null,
    updated: new Date(),
  };
}

export function profileHasEth(profile: XUserProfile): boolean {
  return profileExtractEns(profile) !== null;
}
