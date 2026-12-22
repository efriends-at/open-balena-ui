import { Router } from 'express';
import authorize from '../middleware/authorize';
import dosProtect from '../middleware/dosProtect';
import { createServiceStatusReader } from '../serviceStatus';

const router = Router();
const readServiceStatus = createServiceStatusReader();

router.get('/service-status', ...dosProtect, authorize, async (req, res) => {
  res.json({ services: await readServiceStatus(req.headers.authorization!) });
});

export default router;
