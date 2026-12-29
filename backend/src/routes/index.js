import { Router } from 'express';
import { hubStatus, isDataReady, isOpen } from '../config/db.js';
import { workerHealth } from '../jobs/runtime.js';
import { authenticate } from '../middleware/authenticate.js';
import notificationsRoutes from './notifications.routes.js';
import auditsRoutes from './audits.routes.js';
import authRoutes from './auth.routes.js';
import calendarRoutes from './calendar.routes.js';
import changelogRoutes from './changelog.routes.js';
import evidenceRoutes from './evidence.routes.js';
import groupsRoutes from './groups.routes.js';
import importsRoutes from './imports.routes.js';
import occurrencesRoutes, { validationsRouter } from './occurrences.routes.js';
import ottoRoutes from './otto.routes.js';
import programRoutes from './program.routes.js';
import reportsRoutes from './reports.routes.js';
import settingsRoutes from './settings.routes.js';
import usersRoutes from './users.routes.js';

const router = Router();

// Public
router.get('/health', async (_req, res) => {
  const dbOk = isOpen() && isDataReady();
  const worker = isOpen() ? await workerHealth().catch(() => ({ status: 'unknown', lastRunAt: null })) : { status: 'unknown', lastRunAt: null };
  res.status(dbOk ? 200 : 503).json({ api: 'ok', db: dbOk ? 'ok' : 'down', dataHub: hubStatus(), worker });
});
router.use('/auth', authRoutes);

// Everything below requires a session.
router.use(authenticate);
router.use('/users', usersRoutes);
router.use('/groups', groupsRoutes);
router.use('/audits', auditsRoutes);
router.use('/occurrences', occurrencesRoutes);
router.use('/evidence', evidenceRoutes);
router.use('/validations', validationsRouter);
router.use('/program', programRoutes);
router.use('/reports', reportsRoutes);
router.use('/calendar', calendarRoutes);
router.use('/imports', importsRoutes);
router.use('/changelog', changelogRoutes);
router.use('/settings', settingsRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/otto', ottoRoutes);

export default router;
