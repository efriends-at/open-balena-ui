// Memory that the Raspberry Pi's graphics overlay (vc4-kms-v3d, vc4-fkms-v3d) reserves at boot.
// The device does not report it, so it is read from the configuration variable for `dtoverlay`.

import { pickVariable, type ConfigVariable } from './configVariables';

const OVERLAY_NAMES = ['BALENA_HOST_CONFIG_dtoverlay', 'RESIN_HOST_CONFIG_dtoverlay'] as const;

/** Reserved without the overlay too, so not worth a hint. */
const DEFAULT_RESERVE_MB = 64;

/** What vc4-fkms-v3d reserves without a size (measured on devices with 512 MB, not known for others). */
const FKMS_RESERVE_MB = 256;
const FKMS_DEVICE_MB = 512;

export interface GraphicsReserve {
  /** undefined: the overlay is on, but how much it reserves is not known */
  megabytes?: number;
}

/** What the graphics overlay reserves; undefined without the overlay. The device's variable wins over the fleet's. */
export const graphicsReserve = (
  deviceVariables: ConfigVariable[] | undefined,
  fleetVariables: ConfigVariable[] | undefined,
  memoryTotal: unknown,
): GraphicsReserve | undefined => {
  const variable = pickVariable(OVERLAY_NAMES, deviceVariables) ?? pickVariable(OVERLAY_NAMES, fleetVariables);
  // one overlay with its parameters: vc4-kms-v3d,cma-320 (several are quoted: "a","b,param")
  const overlay = /(?:^|[\s"])vc4-(f?)kms-v3d[^"]*/.exec(String(variable?.value ?? ''));
  if (!overlay) return undefined;
  const size = /,cma-(\d+)/.exec(overlay[0]);
  if (size) {
    const megabytes = Number(size[1]);
    return megabytes > DEFAULT_RESERVE_MB ? { megabytes } : undefined;
  }
  const total = Number(memoryTotal);
  return overlay[1] && total > 0 && total <= FKMS_DEVICE_MB ? { megabytes: FKMS_RESERVE_MB } : {};
};
