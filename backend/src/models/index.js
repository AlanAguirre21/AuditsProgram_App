/**
 * Registers every Mongoose model. Imported by both entry points (server.js, worker.js) so that
 * populate() works no matter which files a process happens to load.
 */
import './job.models.js';
import './auditDefinition.model.js';
import './twoFactorChallenge.model.js';
import './calendar.model.js';
import './changeLog.model.js';
import './evidence.model.js';
import './group.model.js';
import './import.model.js';
import './notificationLog.model.js';
import './notificationRule.model.js';
import './occurrence.model.js';
import './ottoQuestion.model.js';
import './settings.model.js';
import './user.model.js';
