import { pool, query } from '../db.js';

export const audit = (actorId, action, entity, entityId, details = null, conn = pool) =>
  query(
    'INSERT INTO audit_log (actor_id, action, entity, entity_id, details, created_at) VALUES (?,?,?,?,?,?)',
    [actorId, action, entity, String(entityId), details && JSON.stringify(details), new Date()],
    conn,
  );
