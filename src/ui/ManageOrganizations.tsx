import React from 'react';
import { Box } from '@mui/material';
import { Loading, RaRecord, useGetList } from 'react-admin';
import GenericTransferList, { TransferListOption } from '../components/genericTransferList';
import { useAssignedIds } from './useAssignedIds';
import { t } from '../i18n';

interface OrganizationRecord extends RaRecord {
  name: string;
}

interface ManageOrganizationsProps {
  source: string;
  reference: string;
  target: string;
}

export const ManageOrganizations: React.FC<ManageOrganizationsProps> = ({ source, reference, target }) => {
  const { data: organizationRecords = [], isLoading: organizationsLoading } = useGetList<OrganizationRecord>(
    'organization',
    {
      pagination: { page: 1, perPage: 1000 },
      sort: { field: 'id', order: 'ASC' },
      filter: {},
    },
  );

  const { ids, setIds } = useAssignedIds({ source, reference, target, field: 'is member of-organization' });

  const organizationOptions = React.useMemo<TransferListOption[]>(
    () => organizationRecords.map((organization) => ({ id: organization.id, label: organization.name })),
    [organizationRecords],
  );

  if (organizationsLoading || !ids) {
    return <Loading />;
  }

  return (
    <Box sx={{ width: 800, maxWidth: '100%' }}>
      <strong style={{ margin: '40px 0 10px', display: 'block' }}>{t('Organizations')}</strong>

      <GenericTransferList
        options={organizationOptions}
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

export default ManageOrganizations;
