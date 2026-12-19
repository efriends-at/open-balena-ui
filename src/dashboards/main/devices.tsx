import React from 'react';
import {
  FunctionField,
  Link,
  ReferenceField,
  ResourceContextProvider,
  SearchInput,
  WithListContext,
} from 'react-admin';
import { RowEditButton, RowShowButton } from '../../ui/RowActions';
import { List, TableStatusRow } from '../../ui/emptyAwareList';
import {
  Card,
  CardActions,
  CardContent,
  CardHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
} from '@mui/material';
import EnvVarButton from '../../ui/EnvVarButton';
import DeviceConnectButton from '../../ui/DeviceConnectButton';
import { OnlineField, VpnLastConnectedField } from '../../components/device';
import CopyChip from '../../ui/CopyChip';
import { getSemver } from '../../ui/SemVerChip';
import versions from '../../versions';
import environment from '../../lib/reactAppEnv';
import { deviceOnlineStatusField } from '../../lib/deviceStatus';
import DeviceListRefresh, { VisibleDeviceTableRow } from '../../ui/DeviceListRefresh';
import { steadyDeviceRefreshMs } from '../../lib/deviceRefresh';

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);

const deviceCardFilters = [<SearchInput source='#uuid,device name,status@ilike' alwaysOn />];

export const DeviceCards: React.FC = () => (
  <ResourceContextProvider value='device'>
    <List
      disableSyncWithLocation
      filters={deviceCardFilters}
      sort={{ field: 'connectivity', order: 'DESC' }}
      queryOptions={{ refetchInterval: steadyDeviceRefreshMs, refetchIntervalInBackground: false }}
      title=' '
    >
      <DeviceListRefresh>
        <WithListContext
          render={({ data, isPending }) => (
            <Card sx={{ flex: '1', display: 'flex', flexDirection: 'column' }}>
              <CardHeader title='Devices' />
              <CardContent sx={{ minHeight: 225, overflow: 'auto', flex: '1', p: 0 }}>
                <Table size='small' stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Name</TableCell>
                      <TableCell>Fleet</TableCell>
                      <TableCell>UUID</TableCell>
                      <TableCell>Connection status</TableCell>
                      <TableCell>VPN last connected</TableCell>
                      <TableCell>Release</TableCell>
                      <TableCell>Pinned release</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data?.map((record, index) => (
                      <VisibleDeviceTableRow key={record.id ?? index} deviceId={record.id} hover>
                        <TableCell sx={{ maxWidth: 150 }}>
                          <Tooltip title={record['device name'] ?? ''}>
                            <Link to={`/device/${record.id}/show`}>
                              <span
                                style={{
                                  display: 'block',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {record['device name'] || 'Unnamed device'}
                              </span>
                            </Link>
                          </Tooltip>
                        </TableCell>
                        <TableCell sx={{ maxWidth: 140 }}>
                          <ReferenceField
                            record={record}
                            source='belongs to-application'
                            reference='application'
                            link={false}
                          >
                            <FunctionField
                              render={(fleet) => (
                                <Tooltip title={fleet['app name'] ?? ''}>
                                  <span>{fleet['app name']}</span>
                                </Tooltip>
                              )}
                            />
                          </ReferenceField>
                        </TableCell>
                        <TableCell>
                          <CopyChip title={record.uuid} label={record.uuid.substring(0, 8)} />
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <OnlineField record={record} source={deviceOnlineStatusField} />
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <VpnLastConnectedField record={record} />
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <ReferenceField record={record} source='is running-release' reference='release' link={false}>
                            <FunctionField render={(release) => getSemver(release)} />
                          </ReferenceField>
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {record[isPinnedOnRelease] ? (
                            <ReferenceField record={record} source={isPinnedOnRelease} reference='release' link={false}>
                              <FunctionField render={(release) => getSemver(release)} />
                            </ReferenceField>
                          ) : (
                            '-'
                          )}
                        </TableCell>
                        <TableCell>
                          <CardActions sx={{ p: 0, whiteSpace: 'nowrap' }}>
                            <DeviceConnectButton
                              record={record}
                              label=''
                              size='small'
                              variant='outlined'
                              style={{ minWidth: '0' }}
                            />
                            <RowShowButton record={record} style={{ minWidth: '0' }} />
                            <RowEditButton record={record} style={{ minWidth: '0' }} />
                            <EnvVarButton
                              resource='device'
                              record={record}
                              label=''
                              size='small'
                              variant='outlined'
                              style={{ minWidth: '0' }}
                            />
                          </CardActions>
                        </TableCell>
                      </VisibleDeviceTableRow>
                    ))}
                    {!data?.length ? <TableStatusRow colSpan={8} loading={isPending} /> : null}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        />
      </DeviceListRefresh>
    </List>
  </ResourceContextProvider>
);
