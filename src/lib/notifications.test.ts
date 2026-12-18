import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notificationType } from './notifications';

test("react-admin's completed changes become success toasts, everything else stays", () => {
  assert.equal(notificationType('ra.notification.updated', 'info'), 'success');
  assert.equal(notificationType('ra.notification.deleted', undefined), 'success');
  assert.equal(notificationType('ra.notification.created', 'error'), 'error');
  assert.equal(notificationType('The image download started.', 'info'), 'info');
  assert.equal(notificationType('ra.notification.http_error', 'warning'), 'warning');
});
