import { getAuthMetadata, GetAuthMetadataOK } from 'neurone/lib/api/matrix/client/v1/authMetadata';
import { MatrixRequest, parseMatrixResp } from 'neurone/lib/matrix-request';

export async function discoverOAuth(
  request: MatrixRequest
): Promise<GetAuthMetadataOK | undefined> {
  const response = await request(getAuthMetadata({}));
  if (!response.ok) return undefined;

  const [, metadata] = await parseMatrixResp<GetAuthMetadataOK>(response);
  if (
    typeof metadata?.registration_endpoint === 'string' &&
    metadata.registration_endpoint &&
    Array.isArray(metadata.response_types_supported) &&
    metadata.response_types_supported.includes('code') &&
    Array.isArray(metadata.response_modes_supported) &&
    metadata.response_modes_supported.includes('fragment') &&
    Array.isArray(metadata.code_challenge_methods_supported) &&
    metadata.code_challenge_methods_supported.includes('S256')
  ) {
    return metadata;
  }
  return undefined;
}
