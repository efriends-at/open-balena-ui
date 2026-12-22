import { useAdminAccessContext } from './useAdminAccessContext';

/** Whether the user may open an organization's edit page, i.e. whether to link to it. */
export const useCanEditOrganizations = (): boolean => {
  const { context } = useAdminAccessContext();
  return context != null && (!context.enforcementEnabled || context.globalAdmin || context.organizationAdmin);
};
