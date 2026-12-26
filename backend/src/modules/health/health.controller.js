import { checkDatabase } from './health.service.js';

export async function getHealth(req, res) {
  const databaseUp = await checkDatabase();
  res.status(databaseUp ? 200 : 503).json({
    api: 'up',
    database: databaseUp ? 'up' : 'down',
  });
}
