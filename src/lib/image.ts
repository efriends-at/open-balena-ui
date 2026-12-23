import { useAuthProvider, useDataProvider } from 'react-admin';
import axios from 'axios';
import { deleteAllRelated } from './delete';
import { t } from '../i18n';

export function useDeleteImage() {
  const dataProvider = useDataProvider();
  const authProvider = useAuthProvider();

  return async (image: Record<string, any>) => {
    const relatedIndirectLookups = [
      {
        remoteResource: 'image environment variable',
        remoteField: 'release image',
        viaRemoteField: 'id',
        viaResource: 'image-is part of-release',
        viaLocalField: 'image',
        localField: 'id',
      },
      {
        remoteResource: 'image label',
        remoteField: 'release image',
        viaRemoteField: 'id',
        viaResource: 'image-is part of-release',
        viaLocalField: 'image',
        localField: 'id',
      },
    ];
    const relatedDirectLookups = [
      { remoteResource: 'image-is part of-release', remoteField: 'image', localField: 'id' },
      { remoteResource: 'image install', remoteField: 'installs-image', localField: 'id' },
    ];
    await deleteAllRelated(dataProvider, image, relatedIndirectLookups, relatedDirectLookups);
    const imageLocationHash = image['is stored at-image location'].split('v2/')[1];
    const session = authProvider?.getSession?.();
    if (!session?.jwt) {
      throw new Error(t('Unable to delete image without a valid session'));
    }
    // same origin as the page: the dashboard is served on more than one host (admin., dashboard.),
    // and a fixed REACT_APP_OPEN_BALENA_UI_URL is a cross-origin call (CORS-blocked) from the others
    const response = await axios.post(
      '/deleteRegistryImage',
      { imageLocationHash },
      { headers: { Authorization: `Bearer ${session.jwt}` } },
    );
    if (!response?.data?.success) {
      console.log(`Registry deletion failed: ${response?.data?.message}`);
    }
    await dataProvider.delete('image', { id: image['id'] });
    return Promise.resolve();
  };
}
