import { Router } from 'express';

import psdRouter from './psd';
import latexRouter from './latex';

const router = Router();

router.use('/psd', psdRouter);
router.use('/latex', latexRouter);

export default router;
