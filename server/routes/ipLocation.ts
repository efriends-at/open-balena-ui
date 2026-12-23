import { json, Router } from 'express';
import { ipLocatorFromEnvironment, type IpLocator } from '../ipLocation';
import authorize from '../middleware/authorize';
import dosProtect from '../middleware/dosProtect';

const MAX_ADDRESSES = 5000;

/** A POST, so that the addresses are not part of a URL (and its logs). */
export const createIpLocationRouter = (locatorOf: () => IpLocator | undefined = ipLocatorFromEnvironment): Router => {
  const router = Router();
  let locator: IpLocator | undefined;
  router.post('/ip-locations', ...dosProtect, authorize, json({ limit: '300kb' }), (req, res) => {
    const addresses: unknown = req.body?.addresses;
    if (
      !Array.isArray(addresses) ||
      addresses.length > MAX_ADDRESSES ||
      addresses.some((address) => typeof address !== 'string')
    ) {
      res.status(400).json({ message: `addresses must be a list of at most ${MAX_ADDRESSES} IP addresses` });
      return;
    }
    // created with the first request: the environment is loaded by then
    locator ??= locatorOf();
    try {
      res.json({ locations: locator?.locate(addresses) ?? {} });
    } catch (error) {
      console.error('Could not look up IP locations:', error);
      res.status(500).json({ message: 'The IP location database could not be read' });
    }
  });
  return router;
};

export default createIpLocationRouter();
