export async function revokeToken(
  endpoint: string,
  clientId: string,
  refreshToken: string
): Promise<void> {
  if (!endpoint?.startsWith('https://')) {
    throw new Error('Invalid token revocation endpoint.');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    body: new URLSearchParams({
      client_id: clientId,
      token: refreshToken,
      token_type_hint: 'refresh_token',
    }),
  });

  if (!response.ok) {
    throw new Error(`Could not revoke the new session (HTTP ${response.status}).`);
  }
}
