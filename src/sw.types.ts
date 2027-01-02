export type SessionInfo = {
  userId: string;
  deviceId: string;
  accessToken: string;
  baseUrl: string;
};

export type SessionRequest = {
  type: 'session-request';
  id: number;
  origin: string;
  rejected?: SessionInfo & {
    error: 'M_UNKNOWN_TOKEN' | 'M_USER_LOCKED';
    softLogout?: boolean;
  };
};
