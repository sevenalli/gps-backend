-- Try TimescaleDB; silently skip if the extension is unavailable
DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS timescaledb;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'TimescaleDB not available – using plain PostgreSQL tables';
END $$;

-- ── Vehicles registry ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vehicles (
  equip       VARCHAR(50)  PRIMARY KEY,
  dev         VARCHAR(100),
  first_seen  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  last_seen   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── GPS records ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gps_records (
  time        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  equip       VARCHAR(50)  NOT NULL,
  fix         SMALLINT,
  sat         SMALLINT,
  lat         DOUBLE PRECISION NOT NULL,
  lng         DOUBLE PRECISION NOT NULL,
  spd         DOUBLE PRECISION,
  alt         DOUBLE PRECISION,
  hdop        DOUBLE PRECISION,
  device_ts   BIGINT
);

DO $$ BEGIN
  PERFORM create_hypertable('gps_records', 'time', if_not_exists => TRUE);
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Skipping hypertable for gps_records (TimescaleDB unavailable)';
END $$;

CREATE INDEX IF NOT EXISTS idx_gps_equip_time ON gps_records (equip, time DESC);

-- ── CAN data records ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS can_records (
  time        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  equip       VARCHAR(50)  NOT NULL,
  rpm         DOUBLE PRECISION,
  atorq       DOUBLE PRECISION,
  dtorq       DOUBLE PRECISION,
  tm          DOUBLE PRECISION,
  load_pct    DOUBLE PRECISION,
  ped         DOUBLE PRECISION,
  is_on       SMALLINT,
  fr          DOUBLE PRECISION,
  th          DOUBLE PRECISION,
  ct          DOUBLE PRECISION,
  ft          DOUBLE PRECISION,
  ic          DOUBLE PRECISION,
  op          DOUBLE PRECISION,
  rp          DOUBLE PRECISION,
  bp          DOUBLE PRECISION,
  ip          DOUBLE PRECISION,
  it          DOUBLE PRECISION,
  adp         DOUBLE PRECISION,
  bv          DOUBLE PRECISION,
  wf          SMALLINT,
  es          SMALLINT,
  device_ts   BIGINT
);

DO $$ BEGIN
  PERFORM create_hypertable('can_records', 'time', if_not_exists => TRUE);
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Skipping hypertable for can_records (TimescaleDB unavailable)';
END $$;

CREATE INDEX IF NOT EXISTS idx_can_equip_time ON can_records (equip, time DESC);

-- ── Status records ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS status_records (
  time        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  equip       VARCHAR(50)  NOT NULL,
  dev         VARCHAR(100),
  rssi        SMALLINT,
  gprs        BOOLEAN,
  pgns        VARCHAR(20),
  device_ts   BIGINT
);

DO $$ BEGIN
  PERFORM create_hypertable('status_records', 'time', if_not_exists => TRUE);
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Skipping hypertable for status_records (TimescaleDB unavailable)';
END $$;

CREATE INDEX IF NOT EXISTS idx_status_equip_time ON status_records (equip, time DESC);
