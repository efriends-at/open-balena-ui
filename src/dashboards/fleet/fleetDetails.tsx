import * as React from 'react';
import { DateField, ReferenceField, TextField, useRecordContext } from 'react-admin';
import type { OpenBalenaDataProvider } from '../../dataProvider/openBalenaDataProvider';
import { useCanEditOrganizations } from '../../hooks/useCanEditOrganizations';
import { TRACK_LATEST_FIELD, pinFleetData, trackLatestData } from '../../lib/fleetTarget';
import { fleetPinField } from '../../lib/targetRelease';
import type { ResourceRecord } from '../../types/resource';
import CopyChip from '../../ui/CopyChip';
import { DetailField, DetailGrid } from '../../ui/DetailFields';
import { FieldEditor, type Choice, type FieldEditorProps } from '../../ui/FieldEditor';
import {
  applicationClass,
  fleetClasses,
  loadFleetChoices,
  loadRecordChoices,
  loadReleases,
} from '../../ui/fieldChoices';
import { FleetTargetRelease } from '../../ui/FleetTargetRelease';
import { getSemver } from '../../ui/SemVerChip';
import { t } from '../../i18n';

/** One detail with its edit pencil. */
const EditableField: React.FC<
  React.PropsWithChildren<{ label: string } & Omit<FieldEditorProps, 'title' | 'iconOnly' | 'children'>>
> = ({ label, children, ...editor }) => {
  const record = useRecordContext<ResourceRecord>();
  return (
    <DetailField
      label={
        <>
          {label}
          <FieldEditor
            title={label}
            currentValue={record?.[editor.source] as number | string | null | undefined}
            iconOnly
            {...editor}
          />
        </>
      }
    >
      {children}
    </DetailField>
  );
};

/** A reference, shown and chosen by the name of the referenced record. */
const EditableReference: React.FC<
  { label: string; source: string; reference: string; nameField: string; link?: false } & Pick<
    FieldEditorProps,
    'loadChoices' | 'required'
  >
> = ({ reference, nameField, link, loadChoices = loadRecordChoices(reference, nameField), ...field }) => (
  <EditableField {...field} loadChoices={loadChoices}>
    <ReferenceField source={field.source} reference={reference} link={link} emptyText={t('None')}>
      <TextField source={nameField} sx={{ fontSize: 'inherit' }} />
    </ReferenceField>
  </EditableField>
);

const yesNo: Choice[] = [
  { id: 'true', name: t('Yes') },
  { id: 'false', name: t('No') },
];

const EditableYesNo: React.FC<{ label: string; source: string }> = ({ label, source }) => {
  const value = String(Boolean(useRecordContext()?.[source]));
  return (
    <EditableField
      label={label}
      source={source}
      currentValue={value}
      required
      loadChoices={async () => yesNo}
      updateData={(chosen) => ({ [source]: chosen === 'true' })}
    >
      {yesNo.find((choice) => choice.id === value)?.name}
    </EditableField>
  );
};

const LATEST = 'latest';

const loadTargetChoices = async (dataProvider: OpenBalenaDataProvider, fleet: ResourceRecord): Promise<Choice[]> => {
  const releases = await loadReleases(dataProvider, fleet.id);
  return [
    { id: LATEST, name: t('Track latest release'), updateData: trackLatestData(releases) },
    ...releases.map((release) => ({
      id: release.id,
      name: getSemver(release),
      updateData: pinFleetData(release.id),
    })),
  ];
};

const FleetDetails: React.FC = () => {
  const record = useRecordContext<ResourceRecord>();
  const canEditOrganizations = useCanEditOrganizations();
  if (!record) return null;

  const uuid = String(record.uuid ?? '');
  const fleetClass = applicationClass ? String(record[applicationClass] ?? '') : '';
  return (
    <DetailGrid>
      <EditableReference
        label={t('Organization')}
        source='organization'
        reference='organization'
        nameField='name'
        link={canEditOrganizations ? undefined : false}
        required
      />

      <EditableField label={t('Slug')} source='slug' required>
        <CopyChip title={String(record.slug ?? '')} label={String(record.slug ?? '')} />
      </EditableField>

      <DetailField label={t('UUID')}>
        <CopyChip title={uuid} label={uuid.slice(0, 7)} />
      </DetailField>

      <EditableReference
        label={t('Device Type')}
        source='is for-device type'
        reference='device type'
        nameField='slug'
        link={false}
        required
      />

      <EditableField
        label={t('Target Release')}
        source={fleetPinField}
        currentValue={record[TRACK_LATEST_FIELD] ? LATEST : (record[fleetPinField] as number | null)}
        required
        loadChoices={loadTargetChoices}
      >
        <FleetTargetRelease />
      </EditableField>

      <DetailField label={t('Created')}>
        <DateField source='created at' showTime sx={{ fontSize: 'inherit' }} />
      </DetailField>

      <EditableReference
        label={t('Fleet Type')}
        source='application type'
        reference='application type'
        nameField='name'
        link={false}
        required
      />

      {applicationClass ? (
        <EditableField label={t('Class')} source={applicationClass} required loadChoices={async () => fleetClasses}>
          {fleetClasses.find(({ id }) => id === fleetClass)?.name ?? fleetClass}
        </EditableField>
      ) : null}

      <EditableReference
        label={t('Depends on Fleet')}
        source='depends on-application'
        reference='application'
        nameField='app name'
        loadChoices={async (dataProvider) =>
          (await loadFleetChoices(dataProvider)).filter((fleet) => fleet.id !== record.id)
        }
      />

      <EditableYesNo label={t('Host')} source='is host' />
      <EditableYesNo label={t('Archived')} source='is archived' />
      <EditableYesNo label={t('Public')} source='is public' />
    </DetailGrid>
  );
};

export default FleetDetails;
