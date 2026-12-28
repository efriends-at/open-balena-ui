import * as React from 'react';
import type { ConfirmChange, UpdatingDevice } from '../lib/osUpdateGuard';
import { t, tn } from '../i18n';
import { ConfirmationDialog } from './ConfirmationDialog';

// The question of lib/osUpdateGuard. The data provider is created outside of React, so the dialog in the
// layout registers itself here.

let ask: ConfirmChange | undefined;

/** For the data provider; without the dialog (e.g. on the login page) nothing is held back. */
export const confirmDuringOsUpdate: ConfirmChange = async (devices) => (ask ? ask(devices) : true);

const SHOWN = 5;

const deviceNames = (devices: UpdatingDevice[]): string => {
  const names = devices.slice(0, SHOWN).map((device) => device.name);
  const more = devices.length - names.length;
  return [...names, ...(more ? [t('%{count} more', { count: more })] : [])].join(', ');
};

/** The hint for actions that reboot a device. */
export const abortsOsUpdate = () =>
  t(
    'A Host OS update is running on this device. A reboot now aborts it, and the Supervisor gives up after three attempts.',
  );

export const OsUpdateWarning: React.FC = () => {
  const [question, setQuestion] = React.useState<{ devices: UpdatingDevice[]; answer: (yes: boolean) => void }>();

  React.useEffect(() => {
    const show: ConfirmChange = (devices) => new Promise((answer) => setQuestion({ devices, answer }));
    ask = show;
    return () => {
      if (ask === show) ask = undefined;
    };
  }, []);

  if (!question) return null;
  return (
    <ConfirmationDialog
      title={t('Host OS update in progress')}
      content={
        <>
          {tn(
            question.devices.length,
            'This device is installing a new balenaOS or is about to: %{devices}.',
            'These devices are installing a new balenaOS or are about to: %{devices}.',
            { devices: deviceNames(question.devices) },
          )}
          <br />
          <br />
          {t(
            'This change can reboot the device and abort the update. The Supervisor gives up after three attempts. It is better to wait until the update is done.',
          )}
        </>
      }
      confirmButtonText={t('Change anyway')}
      onConfirm={() => question.answer(true)}
      onClose={() => {
        // after "Change anyway" this has no effect
        question.answer(false);
        setQuestion(undefined);
      }}
    />
  );
};
