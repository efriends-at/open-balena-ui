import * as React from 'react';
import {
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  DialogContent,
  IconButton,
  MenuItem,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Dialog, DialogTitle } from '../ui/AppDialog';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import EditIcon from '@mui/icons-material/Edit';
import OpenInFullIcon from '@mui/icons-material/OpenInFull';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { fleetTypeChangelog, fleetTypeOf } from '../lib/fleetType';
import {
  Link,
  Loading,
  Show,
  useDataProvider,
  useGetList,
  useGetMany,
  useGetOne,
  useNotify,
  useRecordContext,
  useUpdate,
} from 'react-admin';
import { TableStatusRow } from '../ui/emptyAwareList';
import type { RaRecord } from 'react-admin';
import CopyChip from '../ui/CopyChip';
import { ServiceBadge } from '../ui/ServiceBadge';
import DeleteReleaseButton from '../ui/DeleteReleaseButton';
import { useDocumentTitle } from '../ui/DocumentTitle';
import { getSemver } from '../ui/SemVerChip';
import { deviceListPath } from '../lib/deviceListLink';
import { cleanBuildLog, formatBytes, formatDuration } from '../lib/releaseDetails';
import { toYaml } from '../lib/yaml';

// Release detail page, laid out like balenaCloud's: status strip, known issues, summary, notes and
// services on the left; the docker-compose file and the build logs on the right.

const RELEASE_FLEET_FILTER = 'belongs to-application@eq';

export const releaseListPathForFleet = (fleetId: unknown): string =>
  `/release?filter=${encodeURIComponent(JSON.stringify({ [RELEASE_FLEET_FILTER]: Number(fleetId) }))}`;

const idOf = (value: unknown): number | undefined => {
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) return idOf(value[0]);
  if (value && typeof value === 'object')
    return idOf((value as { id?: unknown; __id?: unknown }).id ?? (value as any).__id);
  return undefined;
};

const codeSx = {
  m: 0,
  p: 2,
  bgcolor: '#06232b',
  color: '#e8eef0',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  fontSize: 13,
  lineHeight: 1.55,
  whiteSpace: 'pre',
  overflow: 'auto',
} as const;

const fieldGridSx = {
  display: 'grid',
  gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
  gap: 2,
  p: 2,
} as const;

const download = (name: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

const Panel: React.FC<React.PropsWithChildren<{ title?: React.ReactNode; actions?: React.ReactNode; sx?: object }>> = ({
  title,
  actions,
  children,
  sx,
}) => (
  <Card sx={{ mb: 2, ...sx }}>
    {title && (
      <Box sx={{ display: 'flex', alignItems: 'center', px: 2, py: 1.5, minHeight: 56 }}>
        <Typography variant='h6' sx={{ flex: 1, fontSize: 18 }}>
          {title}
        </Typography>
        {actions}
      </Box>
    )}
    {children}
  </Card>
);

const Field: React.FC<React.PropsWithChildren<{ label: React.ReactNode }>> = ({ label, children }) => (
  <Box>
    <Typography variant='caption' color='text.secondary' sx={{ textTransform: 'uppercase', fontWeight: 500 }}>
      {label}
    </Typography>
    <Box sx={{ mt: 0.5, fontSize: 14 }}>{children ?? '–'}</Box>
  </Box>
);

const YesNo: React.FC<{ value: boolean; title?: string }> = ({ value, title }) => (
  <Tooltip title={title ?? ''}>
    {value ? <CheckCircleIcon fontSize='small' color='success' /> : <CancelIcon fontSize='small' color='error' />}
  </Tooltip>
);

const StatusLabel: React.FC<{ status: unknown }> = ({ status }) => {
  const text = String(status ?? 'unknown');
  if (text === 'success')
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <CheckCircleIcon fontSize='small' color='success' /> Succeeded
      </Box>
    );
  if (text === 'failed' || text === 'error' || text === 'cancelled')
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <CancelIcon fontSize='small' color='error' /> {text[0].toUpperCase() + text.slice(1)}
      </Box>
    );
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      <CircularProgress size={14} /> {text}
    </Box>
  );
};

// Text field of the release that can be changed in place (known issues, release notes).
const EditableText: React.FC<{
  record: RaRecord;
  field: string;
  title: string;
  empty: string;
  /** more actions in the panel header, before the edit button */
  extraActions?: React.ReactNode;
}> = ({ record, field, title, empty, extraActions }) => {
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState('');
  const [update, { isPending }] = useUpdate();
  const notify = useNotify();
  const current = typeof record[field] === 'string' ? (record[field] as string) : '';

  const save = () =>
    update(
      'release',
      { id: record.id, data: { [field]: value.trim() ? value : null }, previousData: record },
      {
        onSuccess: () => setEditing(false),
        onError: (error: any) => notify(`Could not save: ${error?.message ?? error}`, { type: 'error' }),
      },
    );

  return (
    <Panel
      title={title}
      actions={
        !editing && (
          <>
            {extraActions}
            <Tooltip title={`Edit ${title.toLowerCase()}`}>
              <IconButton
                size='small'
                onClick={() => {
                  setValue(current);
                  setEditing(true);
                }}
              >
                <EditIcon fontSize='small' />
              </IconButton>
            </Tooltip>
          </>
        )
      }
    >
      <Box sx={{ px: 2, pb: 2 }}>
        {editing ? (
          <>
            <TextField
              fullWidth
              multiline
              minRows={3}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoFocus
            />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1 }}>
              <Button size='small' onClick={() => setEditing(false)} disabled={isPending}>
                Cancel
              </Button>
              <Button size='small' variant='contained' onClick={save} disabled={isPending}>
                Save
              </Button>
            </Box>
          </>
        ) : current ? (
          <Typography variant='body2' sx={{ whiteSpace: 'pre-wrap' }}>
            {current}
          </Typography>
        ) : (
          <Typography variant='body2' sx={{ fontStyle: 'italic' }} color='text.secondary'>
            {empty}
          </Typography>
        )}
      </Box>
    </Panel>
  );
};

interface ServiceBuild {
  id: number;
  name: string;
  image: RaRecord;
}

const ComposePanel: React.FC<{ composition: unknown }> = ({ composition }) => {
  const yaml = composition ? toYaml(composition) : '';
  return (
    <Panel
      title='docker-compose.yml'
      actions={
        yaml && (
          <Tooltip title='Download docker-compose.yml'>
            <IconButton size='small' onClick={() => download('docker-compose.yml', yaml)}>
              <DownloadIcon fontSize='small' />
            </IconButton>
          </Tooltip>
        )
      }
    >
      {yaml ? (
        <Box component='pre' sx={{ ...codeSx, maxHeight: 420 }}>
          {yaml}
        </Box>
      ) : (
        <Typography variant='body2' color='text.secondary' sx={{ px: 2, pb: 2 }}>
          This release has no composition.
        </Typography>
      )}
    </Panel>
  );
};

const OVERVIEW = 'overview';

const BuildLogsPanel: React.FC<{ release: RaRecord; services: ServiceBuild[] }> = ({ release, services }) => {
  const sources = React.useMemo(() => {
    const list: { key: string; label: string; log: string }[] = [];
    const overview = cleanBuildLog(release['build log']);
    if (overview) list.push({ key: OVERVIEW, label: 'Build Overview', log: overview });
    for (const service of services) {
      const log = cleanBuildLog(service.image['build log']);
      if (log) list.push({ key: String(service.id), label: service.name, log });
    }
    return list;
  }, [release, services]);
  const [selected, setSelected] = React.useState<string>();
  const [fullScreen, setFullScreen] = React.useState(false);
  const current = sources.find((source) => source.key === selected) ?? sources[0];

  const log = current && (
    <Box component='pre' sx={{ ...codeSx, ...(fullScreen ? { flex: 1 } : { maxHeight: 520 }) }}>
      {current.log}
    </Box>
  );
  const picker = sources.length > 1 && (
    <Select
      size='small'
      value={current?.key ?? ''}
      onChange={(e) => setSelected(String(e.target.value))}
      sx={{ mr: 1 }}
    >
      {sources.map((source) => (
        <MenuItem key={source.key} value={source.key}>
          {source.label}
        </MenuItem>
      ))}
    </Select>
  );
  const fileName = current
    ? `build-${getSemver(release)}-${current.key === OVERVIEW ? 'overview' : current.label}.log`
    : '';

  return (
    <>
      <Panel
        title='Build logs'
        actions={
          current && (
            <>
              {picker}
              <Tooltip title='Download log'>
                <IconButton size='small' onClick={() => download(fileName, current.log)}>
                  <DownloadIcon fontSize='small' />
                </IconButton>
              </Tooltip>
              <Tooltip title='Full screen'>
                <IconButton size='small' onClick={() => setFullScreen(true)}>
                  <OpenInFullIcon fontSize='small' />
                </IconButton>
              </Tooltip>
            </>
          )
        }
      >
        {current ? (
          !fullScreen && log
        ) : (
          <Typography variant='body2' color='text.secondary' sx={{ px: 2, pb: 2 }}>
            No build logs were stored for this release (releases pushed with a local build have none).
          </Typography>
        )}
      </Panel>
      <Dialog fullScreen open={fullScreen} onClose={() => setFullScreen(false)}>
        <DialogTitle actions={picker}>Build logs · {getSemver(release)}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', p: 0 }}>{fullScreen && log}</DialogContent>
      </Dialog>
    </>
  );
};

const ServicesTable: React.FC<{ services: ServiceBuild[]; loading: boolean }> = ({ services, loading }) => {
  const [dockerfile, setDockerfile] = React.useState<ServiceBuild>();
  return (
    <Panel>
      <Table size='small'>
        <TableHead>
          <TableRow>
            <TableCell width={40} />
            <TableCell>Service</TableCell>
            <TableCell>Size</TableCell>
            <TableCell>Build duration</TableCell>
            <TableCell align='center'>Dockerfile</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {!services.length ? <TableStatusRow colSpan={5} loading={loading} /> : null}
          {services.map((service) => (
            <TableRow key={service.id}>
              <TableCell>
                {service.image.status === 'success' ? (
                  <CheckCircleIcon fontSize='small' color='success' />
                ) : (
                  <Tooltip title={String(service.image.status ?? '')}>
                    <CancelIcon fontSize='small' color='error' />
                  </Tooltip>
                )}
              </TableCell>
              <TableCell>
                <ServiceBadge name={service.name} />
              </TableCell>
              <TableCell>{formatBytes(service.image['image size']) || '–'}</TableCell>
              <TableCell>
                {formatDuration(service.image['start timestamp'], service.image['end timestamp']) || '–'}
              </TableCell>
              <TableCell align='center'>
                {service.image.dockerfile ? (
                  <Tooltip title='Show Dockerfile'>
                    <IconButton size='small' onClick={() => setDockerfile(service)}>
                      <DescriptionOutlinedIcon fontSize='small' />
                    </IconButton>
                  </Tooltip>
                ) : (
                  '–'
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Dialog open={!!dockerfile} onClose={() => setDockerfile(undefined)} maxWidth='lg' fullWidth>
        <DialogTitle
          actions={
            <Tooltip title='Download Dockerfile'>
              <IconButton onClick={() => dockerfile && download('Dockerfile', String(dockerfile.image.dockerfile))}>
                <DownloadIcon />
              </IconButton>
            </Tooltip>
          }
        >
          Dockerfile · {dockerfile?.name}
        </DialogTitle>
        <DialogContent sx={{ p: 0 }}>
          <Box component='pre' sx={codeSx}>
            {String(dockerfile?.image.dockerfile ?? '')}
          </Box>
        </DialogContent>
      </Dialog>
    </Panel>
  );
};

const ReleaseDetails: React.FC = () => {
  const record = useRecordContext();
  const version = record ? getSemver(record) : undefined;
  useDocumentTitle(version);
  const dataProvider = useDataProvider();

  const fleetId = idOf(record?.['belongs to-application']);
  const authorId = idOf(record?.['is created by-user']);
  const { data: fleet } = useGetOne('application', { id: fleetId }, { enabled: fleetId != null });
  const fleetType = fleetTypeOf(fleet);
  const changelog = fleetType ? fleetTypeChangelog[fleetType] : undefined;
  const { data: author } = useGetOne('user', { id: authorId }, { enabled: authorId != null });
  const { total: deviceCount } = useGetList(
    'device',
    {
      filter: { 'is running-release': record?.id },
      pagination: { page: 1, perPage: 1 },
      sort: { field: 'id', order: 'ASC' },
    },
    { enabled: record != null },
  );
  const { data: tags = [] } = useGetList(
    'release tag',
    {
      filter: { release: record?.id },
      pagination: { page: 1, perPage: 100 },
      sort: { field: 'tag key', order: 'ASC' },
    },
    { enabled: record != null },
  );
  const { data: releaseImages = [], isPending: linksPending } = useGetList(
    'release image',
    {
      filter: { 'is part of-release': record?.id },
      pagination: { page: 1, perPage: 100 },
      sort: { field: 'id', order: 'ASC' },
    },
    { enabled: record != null },
  );
  const imageIds = releaseImages.map((link) => idOf(link.image)).filter((id): id is number => id != null);
  const { data: images = [], isPending: imagesPending } = useGetMany(
    'image',
    { ids: imageIds },
    { enabled: imageIds.length > 0 },
  );
  const serviceIds = images
    .map((image) => idOf(image['is a build of-service']))
    .filter((id): id is number => id != null);
  const { data: serviceRecords = [] } = useGetMany('service', { ids: serviceIds }, { enabled: serviceIds.length > 0 });

  if (!record) return <Loading />;

  const services: ServiceBuild[] = images
    .map((image) => {
      const serviceId = idOf(image['is a build of-service']);
      const service = serviceRecords.find((s) => s.id === serviceId);
      return { id: Number(image.id), name: String(service?.['service name'] ?? `image ${image.id}`), image };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const totalSize = images.reduce((sum, image) => sum + (Number(image['image size']) || 0), 0);
  const commit = typeof record.commit === 'string' ? record.commit : '';
  const created = record['created at'] ? new Date(String(record['created at'])) : undefined;
  const invalidated = Boolean(record['is invalidated']);

  return (
    <Box sx={{ pt: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1, fontSize: 14 }}>
        <Link to='/application'>Fleets</Link>
        <ChevronRightIcon fontSize='small' color='disabled' />
        {fleetId != null && (
          <>
            <Link to={`/application/${fleetId}`}>{String(fleet?.['app name'] ?? fleetId)}</Link>
            <ChevronRightIcon fontSize='small' color='disabled' />
          </>
        )}
        <Link to={fleetId != null ? releaseListPathForFleet(fleetId) : '/release'}>Releases</Link>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 2, gap: 2 }}>
        <Tooltip title={commit} placement='top' arrow>
          <Typography variant='h4' sx={{ flex: 1, fontWeight: 500 }}>
            {version}
          </Typography>
        </Tooltip>
        <DeleteReleaseButton variant='outlined' size='small' context={dataProvider} redirect='list'>
          Delete
        </DeleteReleaseButton>
      </Box>

      <Panel>
        <Box sx={fieldGridSx}>
          <Box>
            <Field label='Deployment'>
              <StatusLabel status={record.status} />
            </Field>
          </Box>
          <Box>
            <Field label='Valid'>
              <YesNo
                value={!invalidated}
                title={
                  invalidated ? String(record['invalidation reason'] ?? 'invalidated') : 'Devices can run this release'
                }
              />
            </Field>
          </Box>
          <Box>
            <Field label='Finalized'>
              <YesNo
                value={Boolean(record['is final'])}
                title={record['is final'] ? 'Final release' : 'Draft release'}
              />
            </Field>
          </Box>
          <Box>
            <Field label='Passing tests'>
              <YesNo value={record['is passing tests'] !== false} />
            </Field>
          </Box>
        </Box>
      </Panel>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' },
          columnGap: 2,
          alignItems: 'start',
        }}
      >
        <Box>
          <EditableText record={record} field='known issue list' title='Known issues' empty='No known issues' />

          <Panel>
            <Box sx={fieldGridSx}>
              <Box>
                <Field label='Released'>
                  {created && (
                    <Tooltip title={created.toLocaleString()}>
                      <span>{created.toLocaleDateString()}</span>
                    </Tooltip>
                  )}
                </Field>
              </Box>
              <Box>
                <Field label='Author'>
                  {author ? String(author.username ?? author.email ?? author.id) : undefined}
                </Field>
              </Box>
              <Box>
                <Field label='Commit'>{commit && <CopyChip title={commit} label={commit.slice(0, 7)} />}</Field>
              </Box>
              <Box>
                <Field label='Running on'>
                  {deviceCount != null && (
                    <Link to={deviceListPath({ 'is running-release@in': [record.id] })}>
                      {deviceCount} device{deviceCount === 1 ? '' : 's'}
                    </Link>
                  )}
                </Field>
              </Box>
              <Box>
                <Field label='Build duration'>
                  {formatDuration(record['start timestamp'], record['end timestamp']) || undefined}
                </Field>
              </Box>
              <Box>
                <Field label='Image size'>{totalSize ? formatBytes(totalSize) : undefined}</Field>
              </Box>
              <Box>
                <Field label='Source'>{record.source ? String(record.source) : undefined}</Field>
              </Box>
              <Box>
                <Field label='Type'>{record['is final'] ? 'final' : 'draft'}</Field>
              </Box>
              <Box sx={{ gridColumn: '1 / -1' }}>
                <Field label={`Tags (${tags.length})`}>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                    {tags.map((tag) => (
                      <Chip
                        key={tag.id}
                        size='small'
                        variant='outlined'
                        color='info'
                        label={
                          <>
                            <b>{String(tag['tag key'])}:</b> {String(tag.value ?? '')}
                          </>
                        }
                      />
                    ))}
                    <Chip
                      size='small'
                      label='Manage tags'
                      component={Link}
                      to={`/release tag?filter=${encodeURIComponent(JSON.stringify({ release: record.id }))}`}
                      clickable
                    />
                  </Box>
                </Field>
              </Box>
            </Box>
          </Panel>

          <EditableText
            record={record}
            field='note'
            title='Release notes'
            empty='No notes'
            extraActions={
              changelog ? (
                <Button
                  size='small'
                  variant='text'
                  href={changelog}
                  target='_blank'
                  rel='noopener noreferrer'
                  endIcon={<OpenInNewIcon fontSize='small' />}
                >
                  Upstream changelog
                </Button>
              ) : null
            }
          />

          <ServicesTable services={services} loading={linksPending || (imageIds.length > 0 && imagesPending)} />
        </Box>

        <Box>
          <ComposePanel composition={record.composition} />
          <BuildLogsPanel release={record} services={services} />
        </Box>
      </Box>
    </Box>
  );
};

export const ReleaseShow: React.FC = () => (
  <Show component='div' actions={false} title='Release'>
    <ReleaseDetails />
  </Show>
);

export default ReleaseShow;
