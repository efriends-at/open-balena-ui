import * as React from 'react';
import { useAuthProvider } from 'react-admin';
import { remoteEvents, remoteJson, type RemoteBody } from '../lib/remoteRequest';
import { t } from '../i18n';

/** The /remote/* requests for one device, with the user's session. */
export const useRemoteDevice = (deviceUuid: string | undefined) => {
  const authProvider = useAuthProvider();
  return React.useMemo(() => {
    const prepare = (body: RemoteBody) => {
      const jwt = authProvider?.getSession?.()?.jwt as string | undefined;
      if (!jwt) throw new Error(t('No valid session'));
      if (!deviceUuid) throw new Error(t('No device'));
      return { jwt, body: { deviceUuid, ...body } };
    };
    return {
      json: <T>(path: string, body: RemoteBody = {}, signal?: AbortSignal): Promise<T> => {
        const request = prepare(body);
        return remoteJson<T>(request.jwt, path, request.body, signal);
      },
      events: <E>(path: string, body: RemoteBody, onEvent: (event: E) => void, signal?: AbortSignal) => {
        const request = prepare(body);
        return remoteEvents<E>(request.jwt, path, request.body, onEvent, signal);
      },
    };
  }, [authProvider, deviceUuid]);
};
