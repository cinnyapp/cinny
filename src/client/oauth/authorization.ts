import { GetAuthMetadataOK } from 'neurone/lib/api/matrix/client/v1/authMetadata';
import { registerClient } from './registration';

export const PENDING_OAUTH_KEY = 'oauth-pending';

export type PendingOAuth = {
  state: string;
  reauthUserId?: string;
  verifier: string;
  deviceId: string;
  clientId: string;
  baseUrl: string;
  issuer: string;
  tokenEndpoint: string;
  revocationEndpoint: string;
  expiresAt: number;
};

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

export async function authorize(
  metadata: GetAuthMetadataOK,
  baseUrl: string,
  redirectUri: string,
  createAccount?: boolean,
  reauth?: { userId: string; deviceId: string }
): Promise<URL> {
  const url = new URL(metadata.authorization_endpoint);
  if (url.protocol !== 'https:' || url.hash) {
    throw new Error('Invalid authorization endpoint.');
  }

  const clientId = await registerClient(metadata.registration_endpoint, redirectUri);
  const deviceId = reauth?.deviceId ?? base64Url(crypto.getRandomValues(new Uint8Array(16)));
  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));

  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('response_mode', 'fragment');
  url.searchParams.set('scope', `urn:matrix:client:api:* urn:matrix:client:device:${deviceId}`);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('code_challenge', base64Url(new Uint8Array(digest)));
  if (createAccount && metadata.prompt_values_supported?.includes('create')) {
    url.searchParams.set('prompt', 'create');
  }

  const pending: PendingOAuth = {
    state,
    reauthUserId: reauth?.userId,
    verifier,
    deviceId,
    clientId,
    baseUrl,
    issuer: metadata.issuer,
    tokenEndpoint: metadata.token_endpoint,
    revocationEndpoint: metadata.revocation_endpoint,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  sessionStorage.setItem(PENDING_OAUTH_KEY, JSON.stringify(pending));

  return url;
}
