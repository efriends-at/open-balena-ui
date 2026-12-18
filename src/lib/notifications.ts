// react-admin's own messages for a completed create, save or delete
const COMPLETED_CHANGES = new Set(['ra.notification.created', 'ra.notification.updated', 'ra.notification.deleted']);

/** Toast colour: react-admin's completed changes are successes (green) like the app's own. */
export const notificationType = <T extends string | undefined>(message: unknown, type: T): T | 'success' =>
  (type === 'info' || type === undefined) && typeof message === 'string' && COMPLETED_CHANGES.has(message)
    ? 'success'
    : type;
