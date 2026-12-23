import { formatDateTime } from '../i18n/dateTime';
import * as React from 'react';
import {
  FunctionField,
  ReferenceField,
  ReferenceManyField,
  SearchInput,
  SingleFieldList,
  TextField,
} from 'react-admin';
import { Datagrid } from '../ui/emptyAwareList';
import SemVerChip from '../ui/SemVerChip';
import List from '../ui/AppList';

const searchFilters = [<SearchInput key='search' source='status@ilike' alwaysOn />];

export const ImageList: React.FC = () => {
  return (
    <List filters={searchFilters}>
      <Datagrid bulkActionButtons={false} rowClick={false} size='medium'>
        <TextField label='ID' source='id' />

        <ReferenceField label='Service' source='is a build of-service' reference='service'>
          <TextField source='service name' />
        </ReferenceField>

        <ReferenceManyField
          label='Release Rev.'
          source='id'
          reference='image-is part of-release'
          target='image'
          sortBy='release image/$count'
        >
          <SingleFieldList linkType={false}>
            <ReferenceField
              source='is part of-release'
              reference='release'
              link={(record, reference) => `/${reference}/${record['is part of-release']}`}
            >
              <SemVerChip />
            </ReferenceField>
          </SingleFieldList>
        </ReferenceManyField>

        <FunctionField
          label='Size'
          render={(record) => `${Math.round((record['image size'] / 1000000) * 10) / 10}mb`}
        />

        <TextField label='Status' source='status' />

        <FunctionField
          label='Push Date'
          sortBy='push timestamp'
          render={(record) => formatDateTime(new Date(record['push timestamp']))}
        />
      </Datagrid>
    </List>
  );
};

const image = {
  list: ImageList,
};

export default image;
