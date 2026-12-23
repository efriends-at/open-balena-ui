import { t, tn } from '../i18n';

// Read-only filesystem check of a balenaOS device's partitions (fsck -n through the host OS SSH).
// Shared by the server (which runs the fixed script and turns its output into events) and the dialog.

export const DISK_ROLES = ['boot', 'rootA', 'rootB', 'state', 'data'] as const;
export type DiskRole = (typeof DISK_ROLES)[number];

export const isDiskRole = (value: unknown): value is DiskRole =>
  typeof value === 'string' && (DISK_ROLES as readonly string[]).includes(value);

const DEFAULT_FS: Record<DiskRole, string> = {
  boot: 'vfat',
  rootA: 'ext4',
  rootB: 'ext4',
  state: 'ext4',
  data: 'ext4',
};

const MARK = '@@obui';

// One shell function, called once per partition. The partitions are found by label (resin-* on older
// balenaOS, balena-* on newer), so it works for SD cards, eMMC, NVMe and USB alike. Only roles from
// DISK_ROLES ever reach the script, so nothing the client sends is interpolated.
const FUNCTION = `obui_part() {
  role=$1; check=$2; fs_default=$3; dev=''; label=''
  for l in resin-$role balena-$role; do
    if [ -e "/dev/disk/by-label/$l" ]; then dev=$(readlink -f "/dev/disk/by-label/$l"); label=$l; break; fi
  done
  if [ -z "$dev" ]; then echo "${MARK} missing $role"; return; fi
  fs=$(blkid -o value -s TYPE "$dev" 2>/dev/null); [ -n "$fs" ] || fs=$fs_default
  mm=$(cat "/sys/class/block/\${dev##*/}/dev" 2>/dev/null)
  mps=''
  [ -z "$mm" ] || mps=$(awk -v m="$mm" '$3==m{printf "%s%s", s, $5; s=","}' /proc/self/mountinfo)
  echo "${MARK} part $role $dev $fs $label \${mps:--}"
  [ "$check" = 1 ] || return
  case $fs in
    ext2|ext3|ext4) fsck.ext4 -f -n "$dev" </dev/null 2>&1; code=$? ;;
    vfat|fat|msdos)
      f=$(command -v fsck.fat || command -v fsck.vfat || command -v dosfsck)
      if [ -n "$f" ]; then "$f" -n "$dev" </dev/null 2>&1; code=$?; else echo "No FAT filesystem checker on this device"; code=127; fi ;;
    *) echo "Unsupported filesystem $fs"; code=127 ;;
  esac
  echo "${MARK} done $role $code"
}`;

export const diskCheckScript = (roles: readonly DiskRole[], check: boolean): string =>
  [
    FUNCTION,
    ...DISK_ROLES.filter((role) => roles.includes(role)).map(
      (role) => `obui_part ${role} ${check ? 1 : 0} ${DEFAULT_FS[role]}`,
    ),
  ].join('\n');

export interface DiskPartition {
  role: DiskRole;
  device: string;
  fsType: string;
  label: string;
  // where the partition is mounted, and whether that is in use (the inactive root's own mount is not)
  mountpoints: string[];
  mounted: boolean;
}

// balenaOS keeps the inactive root partition mounted here for host OS updates; nothing writes to it otherwise
export const INACTIVE_ROOT_MOUNT = '/mnt/sysroot/inactive';
const ACTIVE_ROOT_MOUNTS = ['/', '/mnt/sysroot/active'];

export const partitionUsage = (partition: Pick<DiskPartition, 'mountpoints'>): string | undefined => {
  if (partition.mountpoints.some((mp) => ACTIVE_ROOT_MOUNTS.includes(mp))) return t('active root');
  if (partition.mountpoints.length && partition.mountpoints.every((mp) => mp === INACTIVE_ROOT_MOUNT))
    return t('inactive root');
  return partition.mountpoints.length ? t('mounted') : undefined;
};

export type DiskCheckEvent =
  | { type: 'partition'; partition: DiskPartition }
  | { type: 'missing'; role: DiskRole }
  | { type: 'output'; role?: DiskRole; line: string }
  | { type: 'done'; role: DiskRole; exitCode: number }
  | { type: 'error'; message: string }
  | { type: 'end' }
  | { type: 'ping' };

// One line of the script's output → an event. `current` is the partition being checked, for plain output.
export const parseDiskCheckLine = (line: string, current?: DiskRole): DiskCheckEvent | undefined => {
  if (!line.startsWith(`${MARK} `)) return { type: 'output', role: current, line };
  const [kind, role, ...rest] = line
    .slice(MARK.length + 1)
    .trim()
    .split(/\s+/);
  if (!isDiskRole(role)) return undefined;
  if (kind === 'missing') return { type: 'missing', role };
  if (kind === 'done') {
    const exitCode = Number(rest[0]);
    return { type: 'done', role, exitCode: Number.isInteger(exitCode) ? exitCode : 255 };
  }
  if (kind === 'part' && rest.length >= 3) {
    const mountpoints = !rest[3] || rest[3] === '-' ? [] : rest[3].split(',');
    return {
      type: 'partition',
      partition: {
        role,
        device: rest[0],
        fsType: rest[1],
        label: rest[2],
        mountpoints,
        mounted: mountpoints.some((mp) => mp !== INACTIVE_ROOT_MOUNT),
      },
    };
  }
  return undefined;
};

export type DiskStatus = 'idle' | 'running' | 'clean' | 'errors' | 'mounted' | 'failed' | 'missing';

export interface DiskResult {
  status: DiskStatus;
  exitCode?: number;
  problems: number;
}

// e2fsck: 0 clean, 1/2/4 errors found (with -n nothing is fixed), 8+ the check itself failed.
// fsck.fat: 0 clean, 1 errors found, anything else failed. A mounted filesystem changes while it is
// checked, so its errors are only indicative.
export const classifyDiskResult = (fsType: string, exitCode: number, mounted: boolean): DiskStatus => {
  if (exitCode === 0) return 'clean';
  const fat = /^(vfat|fat|msdos)$/.test(fsType);
  const foundErrors = fat ? exitCode === 1 : exitCode > 0 && exitCode < 8;
  if (!foundErrors) return 'failed';
  return mounted ? 'mounted' : 'errors';
};

// The questions fsck -n answers with "no" are the problems it found.
export const isProblemLine = (line: string): boolean => /\?\s+no\.?\s*$/i.test(line);

export interface DiskCheckState {
  partitions: DiskPartition[];
  results: Partial<Record<DiskRole, DiskResult>>;
  output: string[];
  running?: DiskRole;
  error?: string;
}

export const emptyDiskCheck = (partitions: DiskPartition[] = []): DiskCheckState => ({
  partitions,
  results: {},
  output: [],
});

const partitionOf = (state: DiskCheckState, role: DiskRole) => state.partitions.find((p) => p.role === role);

export const applyDiskCheckEvent = (state: DiskCheckState, event: DiskCheckEvent): DiskCheckState => {
  switch (event.type) {
    case 'partition': {
      const { partition } = event;
      const partitions = partitionOf(state, partition.role)
        ? state.partitions.map((p) => (p.role === partition.role ? partition : p))
        : [...state.partitions, partition];
      return {
        ...state,
        partitions,
        running: partition.role,
        results: { ...state.results, [partition.role]: { status: 'running', problems: 0 } },
        output: [...state.output, `$ fsck -f -n ${partition.device}   # ${partition.label}`],
      };
    }
    case 'missing':
      return {
        ...state,
        results: { ...state.results, [event.role]: { status: 'missing', problems: 0 } },
        output: [...state.output, `# ${event.role}: no partition with this label`],
      };
    case 'output': {
      const role = event.role;
      const previous = role ? state.results[role] : undefined;
      return {
        ...state,
        output: [...state.output, event.line],
        results:
          role && previous && isProblemLine(event.line)
            ? { ...state.results, [role]: { ...previous, problems: previous.problems + 1 } }
            : state.results,
      };
    }
    case 'done': {
      const partition = partitionOf(state, event.role);
      const previous = state.results[event.role];
      return {
        ...state,
        running: undefined,
        output: [...state.output, `# exit code ${event.exitCode}`, ''],
        results: {
          ...state.results,
          [event.role]: {
            problems: previous?.problems ?? 0,
            exitCode: event.exitCode,
            status: classifyDiskResult(partition?.fsType ?? 'ext4', event.exitCode, partition?.mounted ?? false),
          },
        },
      };
    }
    case 'error':
      return { ...state, running: undefined, error: event.message, output: [...state.output, `# ${event.message}`] };
    default:
      return state;
  }
};

const FINISHED: DiskStatus[] = ['clean', 'errors', 'mounted', 'failed', 'missing'];

export const diskCheckProgress = (state: DiskCheckState, selected: readonly DiskRole[]): number => {
  if (!selected.length) return 0;
  const finished = selected.filter((role) => FINISHED.includes(state.results[role]?.status ?? 'idle')).length;
  return Math.round((finished / selected.length) * 100);
};

export interface DiskCheckSummary {
  severity: 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
}

const labelOf = (state: DiskCheckState, role: DiskRole) => partitionOf(state, role)?.label ?? role;
const list = (items: string[]) => items.join(', ');

export const summarizeDiskCheck = (state: DiskCheckState, selected: readonly DiskRole[]): DiskCheckSummary => {
  const withStatus = (status: DiskStatus) =>
    selected.filter((role) => state.results[role]?.status === status).map((role) => labelOf(state, role));
  const errors = withStatus('errors');
  const failed = withStatus('failed');
  const mounted = withStatus('mounted');
  const missing = withStatus('missing');
  const notes = [
    mounted.length
      ? tn(
          mounted.length,
          '%{list} is mounted, so its result is indicative only.',
          '%{list} are mounted, so their result is indicative only.',
          { list: list(mounted) },
        )
      : '',
    missing.length ? t('Not found on this device: %{list}.', { list: list(missing) }) : '',
  ].filter(Boolean);

  if (state.error) return { severity: 'error', title: t('The check did not finish'), detail: state.error };
  if (errors.length) {
    const inactiveRoot = selected.some(
      (role) =>
        (role === 'rootA' || role === 'rootB') &&
        state.results[role]?.status === 'errors' &&
        !partitionOf(state, role)?.mounted,
    );
    return {
      severity: 'error',
      title: tn(errors.length, '%{list} has filesystem errors', '%{list} have filesystem errors', {
        list: list(errors),
      }),
      detail: [
        inactiveRoot ? t('The inactive root partition is damaged; the next OS update writes to it.') : '',
        ...notes,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }
  if (failed.length) {
    return {
      severity: 'error',
      title: t('The check of %{list} failed', { list: list(failed) }),
      detail: [t('See the command output.'), ...notes].join(' '),
    };
  }
  if (mounted.length)
    return { severity: 'warning', title: t('No errors on the unmounted partitions'), detail: notes.join(' ') };
  return { severity: 'success', title: t('No filesystem errors found'), detail: notes.join(' ') || undefined };
};
