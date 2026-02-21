-- ETH Leaderboard database schema
-- Run this on a fresh Postgres instance before importing data.

-- Profile table: all tracked Twitter/X accounts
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

-- eth_count table: historical count of .eth profiles per day (for stats charts)
CREATE TABLE IF NOT EXISTS eth_count (
    date timestamp(3) without time zone DEFAULT now() NOT NULL,
    count integer NOT NULL,
    CONSTRAINT eth_count_pkey PRIMARY KEY (date)
);

-- eth_tweet table: tracks which profiles have been tweeted about
CREATE TABLE IF NOT EXISTS eth_tweet (
    id text NOT NULL,
    tweeted boolean DEFAULT true NOT NULL,
    date timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT eth_tweet_pkey PRIMARY KEY (id)
);

-- eth materialized view: filtered/ranked view of profiles with .eth in display name
CREATE MATERIALIZED VIEW IF NOT EXISTS eth AS
SELECT
    "Profile".id,
    "Profile".name,
    regexp_replace(lower("Profile".name), '^((?![^\s(｜|]+(.eth)).)*', '') AS ens,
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
WITH NO DATA;

-- Index for faster lookups on the materialized view
CREATE UNIQUE INDEX IF NOT EXISTS eth_id_idx ON eth (id);
