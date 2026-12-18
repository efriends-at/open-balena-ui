import * as React from 'react';
import { AddNotificationContext, useAddNotificationContext } from 'react-admin';
import { notificationType } from '../lib/notifications';

// react-admin reports its own saves and deletes ("Element created/updated/deleted") as 'info'
// (grey); every other completed change in the app is a green 'success' toast. This passes them on
// as 'success', everything else unchanged.
export const SuccessNotifications: React.FC<React.PropsWithChildren> = ({ children }) => {
  const addNotification = useAddNotificationContext();
  const add = React.useCallback(
    (notification: Parameters<typeof addNotification>[0]) =>
      addNotification({ ...notification, type: notificationType(notification.message, notification.type) }),
    [addNotification],
  );
  return <AddNotificationContext.Provider value={add}>{children}</AddNotificationContext.Provider>;
};

export default SuccessNotifications;
