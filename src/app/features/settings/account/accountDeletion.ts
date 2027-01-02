import { getAuthMetadata, GetAuthMetadataOK } from 'neurone/lib/api/matrix/client/v1/authMetadata';
import { postDeactivate, PostDeactivateOK } from 'neurone/lib/api/matrix/client/v3/account';
import { MatrixErrorData, MatrixRequest, parseMatrixResp } from 'neurone/lib/matrix-request';
import type { Session } from '../../../../client/sessions';
import { ErrorCode } from '../../../cs-errorcode';
import { AuthResponse, AuthType } from '../../../utils/matrix-uia';

export async function getDeletionTarget(
  request: MatrixRequest,
  authType?: Session['authType'],
  metadata?: GetAuthMetadataOK
): Promise<URL | undefined> {
  let config = metadata;
  if (!config) {
    const response = await request(getAuthMetadata({}));
    const [error, data] = await parseMatrixResp<GetAuthMetadataOK>(response);
    if (error) {
      if (
        authType !== 'oauth' &&
        error.status === 404 &&
        error.data.errcode === ErrorCode.M_UNRECOGNIZED
      ) {
        return undefined;
      }
      throw new Error('Could not check how your homeserver manages accounts. Try again later.');
    }
    config = data;
  }

  const uri = config.account_management_uri;
  const url = uri && URL.canParse(uri) ? new URL(uri) : undefined;
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Your homeserver did not provide a secure account management link.');
  }
  const action = 'org.matrix.account_deactivate';
  const actions = config.account_management_actions_supported;
  if (Array.isArray(actions) && actions.includes(action)) {
    url.searchParams.set('action', action);
  }
  return url;
}

export async function deleteAccount(
  ct: { requestAuthJSON: MatrixRequest; clearSession: () => Promise<void> },
  auth?: object
): Promise<AuthResponse | undefined> {
  const response = await ct.requestAuthJSON(postDeactivate({ body: { erase: true, auth } }));
  const [error, result] = await parseMatrixResp<PostDeactivateOK, AuthResponse & MatrixErrorData>(
    response
  );
  if (error) {
    const { data } = error;
    if (error.status === 401 && Array.isArray(data.flows)) {
      const flows = data.flows.filter(
        ({ stages }) =>
          Array.isArray(stages) &&
          stages.length === 1 &&
          !data.completed?.includes(stages[0]) &&
          (stages[0] === AuthType.Password || (stages[0] === AuthType.Sso && data.session))
      );
      if (flows.length > 0) return { ...data, flows };
      throw new Error('Cinny does not support the authentication method your homeserver requires.');
    }
    throw new Error(data.error || 'Your homeserver rejected the deletion request.');
  }
  if (
    response.status !== 200 ||
    (result?.id_server_unbind_result !== 'success' &&
      result?.id_server_unbind_result !== 'no-support')
  ) {
    throw new Error('Your homeserver did not confirm account deletion.');
  }
  try {
    await ct.clearSession();
  } catch {
    throw new Error('Account deleted. Cinny could not clear local data. Reload to sign out.');
  }
  return undefined;
}
