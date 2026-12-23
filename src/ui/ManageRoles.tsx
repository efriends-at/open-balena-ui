import React from 'react';
import { Box } from '@mui/material';
import { Loading, RaRecord, useGetList } from 'react-admin';
import GenericTransferList, { TransferListOption } from '../components/genericTransferList';
import { useAssignedIds } from './useAssignedIds';
import { t } from '../i18n';

interface RoleRecord extends RaRecord {
  name: string;
}

interface ManageRolesProps {
  source: string;
  reference: string;
  target: string;
}

export const ManageRoles: React.FC<ManageRolesProps> = ({ source, reference, target }) => {
  const { data: roleRecords = [], isLoading: rolesLoading } = useGetList<RoleRecord>('role', {
    pagination: { page: 1, perPage: 1000 },
    sort: { field: 'id', order: 'ASC' },
    filter: {},
  });

  const { ids, setIds } = useAssignedIds({ source, reference, target, field: 'role' });

  const roleOptions = React.useMemo<TransferListOption[]>(
    () => roleRecords.map((role) => ({ id: role.id, label: role.name })),
    [roleRecords],
  );

  if (rolesLoading || !ids) {
    return <Loading />;
  }

  return (
    <Box sx={{ width: 800, maxWidth: '100%' }}>
      <strong style={{ margin: '40px 0 10px', display: 'block' }}>{t('Roles')}</strong>

      <GenericTransferList
        options={roleOptions}
        value={ids}
        onChange={setIds}
        availableLabel={t('Available')}
        selectedLabel={t('Selected')}
        listWidth={320}
        listHeight={360}
      />
    </Box>
  );
};

export default ManageRoles;
