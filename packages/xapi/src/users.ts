import { xGet, XApiResponse, XUserProfile, USER_FIELDS } from './client';

export async function lookupUsersByIds(
  ids: string[]
): Promise<XApiResponse<XUserProfile[]>> {
  return xGet<XUserProfile[]>('/2/users', {
    ids: ids.join(','),
    'user.fields': USER_FIELDS,
  });
}

export async function lookupUserByUsername(
  username: string
): Promise<XApiResponse<XUserProfile>> {
  return xGet<XUserProfile>(`/2/users/by/username/${username}`, {
    'user.fields': USER_FIELDS,
  });
}

export async function searchUsers(
  query: string,
  nextToken?: string
): Promise<XApiResponse<XUserProfile[]>> {
  const params: Record<string, string> = {
    query,
    max_results: '100',
    'user.fields': USER_FIELDS,
  };
  if (nextToken) {
    params.next_token = nextToken;
  }
  return xGet<XUserProfile[]>('/2/users/search', params);
}
