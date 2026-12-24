import assert from 'node:assert/strict';
import { test } from 'node:test';
import { graphicsReserve } from './graphicsMemory';

const overlay = (value: string, name = 'RESIN_HOST_CONFIG_dtoverlay') => [{ id: 1, name, value }];

test('graphicsReserve reads the size from the overlay', () => {
  assert.deepEqual(graphicsReserve(overlay('"vc4-kms-v3d,cma-320"'), [], 465), { megabytes: 320 });
  assert.deepEqual(graphicsReserve(overlay('vc4-kms-v3d,cma-128', 'BALENA_HOST_CONFIG_dtoverlay'), [], 957), {
    megabytes: 128,
  });
  assert.deepEqual(graphicsReserve(overlay('"ads7846","vc4-kms-v3d,noaudio,cma-256"'), [], 957), { megabytes: 256 });
});

test('graphicsReserve without a size: only known for vc4-fkms-v3d on 512 MB', () => {
  assert.deepEqual(graphicsReserve(overlay('"vc4-fkms-v3d"'), [], 465), { megabytes: 256 });
  assert.deepEqual(graphicsReserve(overlay('"vc4-fkms-v3d"'), [], 957), {});
  assert.deepEqual(graphicsReserve(overlay('"vc4-fkms-v3d"'), [], undefined), {});
  assert.deepEqual(graphicsReserve(overlay('"vc4-kms-v3d"'), [], 465), {});
});

test('graphicsReserve ignores other overlays, parameters of others and the default size', () => {
  assert.equal(graphicsReserve([], [], 465), undefined);
  assert.equal(graphicsReserve(undefined, undefined, 465), undefined);
  assert.equal(graphicsReserve(overlay('"disable-bt"'), [], 465), undefined);
  assert.equal(graphicsReserve(overlay('"vc4-kms-v3d,cma-64"'), [], 465), undefined);
  assert.deepEqual(graphicsReserve(overlay('"vc4-kms-v3d","other,cma-320"'), [], 465), {});
});

test("graphicsReserve: the device's variable wins over the fleet's", () => {
  const fleet = overlay('"vc4-kms-v3d,cma-320"');
  assert.deepEqual(graphicsReserve([], fleet, 465), { megabytes: 320 });
  assert.equal(graphicsReserve(overlay('"disable-bt"'), fleet, 465), undefined);
});
