import { Pool } from 'pg';

export async function getAdminSetting(pool: Pool, key: string): Promise<string | null> {
  const { rows } = await pool.query(
    `SELECT value FROM admin_settings WHERE key = $1`,
    [key]
  );
  return rows.length > 0 ? rows[0].value : null;
}

export async function setAdminSetting(pool: Pool, key: string, value: string): Promise<void> {
  await pool.query(
    `INSERT INTO admin_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [key, value]
  );
}
