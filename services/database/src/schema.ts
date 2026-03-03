import { Pool } from 'pg';

const CURRENT_VIEW_VERSION = 7;

let schemaInitialized = false;

export async function ensureSchema(pool: Pool): Promise<void> {
  if (schemaInitialized) return;
  console.log('[db] Ensuring schema...');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS "Profile" (
      id text NOT NULL,
      name text,
      handle text,
      location text,
      description text,
      followers integer,
      verified boolean,
      avatar text,
      added timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated timestamp(3) without time zone,
      CONSTRAINT "Profile_pkey" PRIMARY KEY (id)
    );

    ALTER TABLE "Profile" ADD COLUMN IF NOT EXISTS last_verified timestamp;
    ALTER TABLE "Profile" ADD COLUMN IF NOT EXISTS eth_current boolean DEFAULT true;

    CREATE TABLE IF NOT EXISTS eth_count (
      date timestamp(3) without time zone DEFAULT now() NOT NULL,
      count integer NOT NULL,
      CONSTRAINT eth_count_pkey PRIMARY KEY (date)
    );

    CREATE TABLE IF NOT EXISTS eth_tweet (
      id text NOT NULL,
      tweeted boolean DEFAULT true NOT NULL,
      date timestamp without time zone DEFAULT now() NOT NULL,
      CONSTRAINT eth_tweet_pkey PRIMARY KEY (id)
    );

    CREATE TABLE IF NOT EXISTS x_api_usage (
      id serial PRIMARY KEY,
      endpoint text NOT NULL,
      resource_count integer NOT NULL,
      estimated_cost numeric(10,4) NOT NULL,
      called_at timestamp DEFAULT now() NOT NULL,
      metadata jsonb
    );

    CREATE TABLE IF NOT EXISTS admin_settings (
      key text PRIMARY KEY,
      value text NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL
    );

    INSERT INTO admin_settings (key, value) VALUES
      ('daily_budget', '10.00'),
      ('monthly_budget', '150.00')
    ON CONFLICT (key) DO NOTHING;

    CREATE TABLE IF NOT EXISTS submissions (
      id serial PRIMARY KEY,
      wallet_address text NOT NULL,
      handle_submitted text NOT NULL,
      result text NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    );
  `);

  await ensureEthView(pool);

  schemaInitialized = true;
  console.log('[db] Schema ready');
}

async function ensureEthView(pool: Pool): Promise<void> {
  const { rows: versionRows } = await pool.query(
    `SELECT value FROM admin_settings WHERE key = 'eth_view_version'`
  );
  const currentVersion = versionRows.length > 0 ? parseInt(versionRows[0].value) : 0;

  if (currentVersion >= CURRENT_VIEW_VERSION) {
    console.log(`[db] eth view up to date (v${currentVersion})`);
    return;
  }

  console.log(`[db] Upgrading eth view v${currentVersion} → v${CURRENT_VIEW_VERSION}`);
  await pool.query(`DROP MATERIALIZED VIEW IF EXISTS eth`);

  await pool.query(`
    CREATE MATERIALIZED VIEW IF NOT EXISTS eth AS
    SELECT sub.*, rank() OVER (ORDER BY sub.followers DESC) AS rank
    FROM (
      SELECT
        p.id,
        p.name,
        COALESCE(
          substring(lower(p.name) from '([a-z0-9][a-z0-9.-]*\\.eth)'),
          substring(lower(p.description) from '([a-z0-9][a-z0-9.-]*\\.eth)'),
          substring(lower(p.location) from '([a-z0-9][a-z0-9.-]*\\.eth)'),
          substring(lower(p.name) from '([^\\s(｜|]+\\.eth)'),
          substring(lower(p.description) from '([^\\s(｜|]+\\.eth)'),
          substring(lower(p.location) from '([^\\s(｜|]+\\.eth)')
        ) AS ens,
        CASE
          WHEN lower(p.name) LIKE '%.eth%' THEN 'name'
          WHEN lower(p.description) LIKE '%.eth%' THEN 'bio'
          WHEN lower(p.location) LIKE '%.eth%' THEN 'location'
        END AS eth_source,
        p.handle,
        p.location,
        p.description,
        p.followers,
        p.verified,
        p.avatar,
        p.added,
        p.updated
      FROM "Profile" p
      WHERE p.eth_current = true
        AND (
          lower(p.name) LIKE '%.eth%'
          OR lower(p.description) LIKE '%.eth%'
          OR lower(p.location) LIKE '%.eth%'
        )
    ) sub
    WHERE sub.ens IS NOT NULL
      AND length(split_part(sub.ens, '.eth', 1)) >= 3
    WITH NO DATA
  `);

  await pool.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS eth_id_idx ON eth (id)`
  );

  console.log('[db] Refreshing eth materialized view...');
  await pool.query(`REFRESH MATERIALIZED VIEW eth`);
  console.log('[db] eth view populated successfully');

  await pool.query(
    `INSERT INTO admin_settings (key, value) VALUES ('eth_view_version', $1)
     ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
    [CURRENT_VIEW_VERSION.toString()]
  );
}
