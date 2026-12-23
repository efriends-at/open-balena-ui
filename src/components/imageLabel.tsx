import * as React from 'react';
import {
  Create,
  Edit,
  FunctionField,
  ReferenceField,
  SearchInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  required,
} from 'react-admin';
import { RowEditButton, RowDeleteButton } from '../ui/RowActions';
import { Datagrid } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import CopyChip from '../ui/CopyChip';
import ReleaseImageInput from '../ui/ReleaseImageInput';
import Row from '../ui/Row';
import SemVerChip from '../ui/SemVerChip';
import { t } from '../i18n';

const searchFilters = [<SearchInput key='search' source='#label name,value@ilike' alwaysOn />];

export const ImageLabelList: React.FC = () => {
  return (
    <List filters={searchFilters} title={t('Image Labels')}>
      <Datagrid size='medium' rowClick={false}>
        <TextField label='Name' source='label name' />

        <ReferenceField label='Service' source='release image' reference='image-is part of-release' link={false}>
          <ReferenceField source='image' reference='image' link={false}>
            <ReferenceField source='is a build of-service' reference='service' link={false}>
              <TextField source='service name' />
            </ReferenceField>
          </ReferenceField>
        </ReferenceField>

        <ReferenceField
          label='Release Rev.'
          source='release image'
          reference='image-is part of-release'
          sortBy='release image/is part of-release/version'
          link={false}
        >
          <ReferenceField source='is part of-release' reference='release' link={false}>
            <SemVerChip />
          </ReferenceField>
        </ReferenceField>

        <TextField label='Release Image' source='release image' />

        <FunctionField
          label='Value'
          source='value'
          render={(record) => (
            <CopyChip
              title={record.value}
              label={record.value.slice(0, 40) + (record.value.length > 40 ? '...' : '')}
            />
          )}
        />

        <Toolbar>
          <RowEditButton />
          <RowDeleteButton />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

export const ImageLabelCreate: React.FC = () => (
  <Create title={t('Create Image Label')} redirect='list'>
    <SimpleForm>
      <ReleaseImageInput />

      <Row>
        <TextInput label='Name' source='label name' validate={required()} size='large' />
        <TextInput label='Value' source='value' validate={required()} size='large' />
      </Row>
    </SimpleForm>
  </Create>
);

export const ImageLabelEdit: React.FC = () => (
  <Edit title={t('Edit Image Label')}>
    <SimpleForm>
      <ReleaseImageInput />

      <Row>
        <TextInput label='Name' source='label name' validate={required()} size='large' />
        <TextInput label='Value' source='value' validate={required()} size='large' />
      </Row>
    </SimpleForm>
  </Edit>
);

const imageLabel = {
  list: ImageLabelList,
  create: ImageLabelCreate,
  edit: ImageLabelEdit,
};

export default imageLabel;
