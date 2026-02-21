import massive, { Database } from 'massive';

let db: Database;
let initialized = false;

async function ensureSchema(instance: Database) {
  if (initialized) return;

  await instance.query(`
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
  `);

  const viewExists = await instance.query(`
    SELECT 1 FROM pg_matviews WHERE matviewname = 'eth' LIMIT 1
  `);

  if (viewExists.length === 0) {
    await instance.query(`
      CREATE MATERIALIZED VIEW eth AS
      SELECT
        "Profile".id,
        "Profile".name,
        regexp_replace(lower("Profile".name), '^((?![^\\s(｜|]+(.eth)).)*', '') AS ens,
        "Profile".handle,
        "Profile".location,
        "Profile".description,
        "Profile".followers,
        "Profile".verified,
        "Profile".avatar,
        "Profile".added,
        "Profile".updated,
        rank() OVER (ORDER BY "Profile".followers DESC) AS rank
      FROM "Profile"
      WHERE lower("Profile".name) LIKE '%.eth%'
      WITH NO DATA
    `);
    await instance.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS eth_id_idx ON eth (id)
    `);
  }

  initialized = true;

  // Reload massive's table/view registry so it picks up newly created objects
  await instance.reload();
}

export default async function getDb() {
  if (db) return db;

  const instance = await massive(process.env.DATABASE_URL as string);
  await ensureSchema(instance);
  db = instance;
  return db;
}
