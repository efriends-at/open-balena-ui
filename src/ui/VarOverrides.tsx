import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDataProvider, useGetOne, useListContext, useRecordContext } from 'react-admin';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import DevicesIcon from '@mui/icons-material/Devices';
import { OverridesDialog } from './OverridesDialog';
import {
  deviceOnlyVariables,
  fleetResource,
  loadOverrides,
  overrideCountsByName,
  refId,
  type FleetVarKind,
  type OverridesDataProvider,
} from '../lib/varOverrides';
import { t, tn } from '../i18n';

const useOverridesProvider = () => useDataProvider() as unknown as OverridesDataProvider;

/** Blue "<devices icon> N" badge; click opens the overrides dialog. Renders nothing without overrides. */
export const OverridesBadge: React.FC<{ count: number; onClick: () => void }> = ({ count, onClick }) =>
  count > 0 ? (
    <Tooltip title={tn(count, 'Overridden on %{count} device', 'Overridden on %{count} devices')}>
      <Chip
        icon={<DevicesIcon />}
        label={count}
        color='primary'
        size='small'
        clickable
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
      />
    </Tooltip>
  ) : null;

/**
 * Fleet (and service) of a fleet-level record: fleet variables and tags carry `application`, fleet
 * service variables carry `service` (whose fleet is looked up).
 */
const useOverrideScope = (kind: FleetVarKind, record?: Record<string, any>) => {
  const serviceId = kind === 'service' ? refId(record?.service) : undefined;
  const { data: service } = useGetOne('service', { id: serviceId }, { enabled: serviceId != null });
  const fleetId = kind === 'service' ? refId(service?.application) : refId(record?.application);
  return { fleetId: fleetId ?? NaN, serviceId };
};

/**
 * List column for fleet env/config/service variables and fleet tags: number of device overrides of the row.
 * `sortBy='overrides'` (OVERRIDES_SORT) makes the column sortable; the data provider sorts in the browser.
 */
export const OverridesField: React.FC<{ kind: FleetVarKind; label?: string; sortBy?: string }> = ({ kind }) => {
  const record = useRecordContext<Record<string, any>>();
  const { fleetId, serviceId } = useOverrideScope(kind, record);
  return (
    <OverridesOf
      kind={kind}
      fleetId={fleetId}
      serviceId={serviceId}
      name={record?.[fleetResource(kind).nameField] as string | undefined}
    />
  );
};

/** Number of device overrides of one variable or tag; opens the overrides. Nothing without any. */
export const OverridesOf: React.FC<{ kind: FleetVarKind; fleetId: number; serviceId?: number; name?: string }> = ({
  kind,
  fleetId,
  serviceId,
  name,
}) => {
  const dp = useOverridesProvider();
  const [open, setOpen] = React.useState(false);
  // one request for all variables of the fleet, shared by the rows: one per row overloads the API
  const { data: counts } = useQuery({
    queryKey: ['var-overrides-count', kind, fleetId, serviceId],
    queryFn: () => overrideCountsByName(dp, kind, fleetId, serviceId),
    enabled: Number.isFinite(fleetId) && !!name && (kind !== 'service' || serviceId != null),
    staleTime: 30_000,
  });
  const count = name && counts?.get(name);
  if (!count) return null;
  return (
    <>
      <OverridesBadge count={count} onClick={() => setOpen(true)} />
      <OverridesDialog
        kind={kind}
        fleetId={fleetId}
        serviceId={serviceId}
        name={name}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
};

/**
 * Shown above a fleet variable list of one fleet (given, or the list's filter): variables that exist only as device
 * overrides in that fleet (balenaCloud shows them with the value UNSET). Loaded on demand because
 * large fleets have tens of thousands of device variables.
 */
export const DeviceOnlyVariables: React.FC<{ kind: FleetVarKind; fleetId?: number }> = ({
  kind,
  fleetId: givenFleetId,
}) => {
  const { filterValues } = useListContext();
  const fleetId = givenFleetId ?? Number(filterValues?.application);
  const dp = useOverridesProvider();
  const [requested, setRequested] = React.useState(false);
  const [dialogName, setDialogName] = React.useState<string | null>(null);
  React.useEffect(() => setRequested(false), [fleetId]);

  const { data, isPending, error } = useQuery({
    queryKey: ['var-overrides-device-only', kind, fleetId],
    queryFn: async () => {
      const [overrides, fleetVars] = await Promise.all([
        loadOverrides(dp, kind, fleetId),
        dp.getList(fleetResource(kind).resource, {
          pagination: { page: 1, perPage: 1000 },
          sort: { field: fleetResource(kind).nameField, order: 'ASC' },
          filter: { application: fleetId },
        }),
      ]);
      return deviceOnlyVariables(
        overrides,
        fleetVars.data.map((v) => v[fleetResource(kind).nameField] as string),
      );
    },
    enabled: requested && Number.isFinite(fleetId) && fleetId > 0,
    staleTime: 30_000,
  });

  if (!Number.isFinite(fleetId) || fleetId <= 0) return null;

  return (
    <Box sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
      {!requested ? (
        <Button size='small' variant='outlined' startIcon={<DevicesIcon />} onClick={() => setRequested(true)}>
          {kind === 'tag' ? t('Show tags only set on devices') : t('Show variables only set on devices')}
        </Button>
      ) : isPending ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CircularProgress size={18} />
          <Typography variant='body2'>{t('Loading device variables of this fleet...')}</Typography>
        </Box>
      ) : error ? (
        <Alert severity='error'>
          {t('Could not load device variables: %{error}', { error: String((error as Error).message) })}
        </Alert>
      ) : (
        <>
          <Typography variant='subtitle2' sx={{ mb: 1 }}>
            {t('Only set on devices')} ({data?.size ?? 0})
          </Typography>
          {data?.size ? (
            <Table size='small'>
              <TableBody>
                {[...data.entries()].map(([name, count]) => (
                  <TableRow key={name}>
                    <TableCell>{name}</TableCell>
                    <TableCell>
                      <Chip label={t('UNSET')} size='small' color='error' variant='outlined' />
                    </TableCell>
                    <TableCell>
                      <OverridesBadge count={count} onClick={() => setDialogName(name)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Typography variant='body2' color='text.secondary'>
              {kind === 'tag'
                ? t('None - every device tag of this fleet also exists as a fleet tag.')
                : t('None - every device variable of this fleet also exists as a fleet variable.')}
            </Typography>
          )}
          <OverridesDialog
            kind={kind}
            fleetId={fleetId}
            name={dialogName ?? undefined}
            open={dialogName != null}
            onClose={() => setDialogName(null)}
          />
        </>
      )}
    </Box>
  );
};
