export async function registerClient(endpoint: string, clientUri: string): Promise<string> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      application_type: 'web',
      client_name: 'Cinny',
      client_uri: clientUri,
      grant_types: ['authorization_code', 'refresh_token'],
      redirect_uris: [clientUri],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });

  const result = await response.json().catch(() => undefined);
  if (!response.ok) {
    const description =
      typeof result?.error_description === 'string' ? result.error_description.trim() : '';
    const error = typeof result?.error === 'string' ? result.error.trim() : '';
    throw new Error(
      description || error || `Client registration failed (HTTP ${response.status}).`
    );
  }

  const clientId = result?.client_id;
  if (typeof clientId !== 'string' || !clientId.trim()) {
    throw new Error('The server did not return a valid client ID.');
  }

  return clientId;
}
