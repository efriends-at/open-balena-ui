import * as React from 'react';
import { ReferenceField, SearchInput, TextField } from 'react-admin';
import { Datagrid } from '../ui/emptyAwareList';
import List from '../ui/AppList';

const searchFilters = [<SearchInput key='search' source='service name@ilike' alwaysOn />];

export const ServiceList: React.FC = () => {
  return (
    <List filters={searchFilters}>
      <Datagrid size='medium' bulkActionButtons={false} rowClick={false}>
        <TextField label='Name' source='service name' />
        <ReferenceField label='Fleet' source='application' reference='application'>
          <TextField source='app name' />
        </ReferenceField>
        <TextField source='id' />
      </Datagrid>
    </List>
  );
};

const service = {
  list: ServiceList,
};

export default service;
