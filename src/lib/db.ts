import { Pool } from 'pg'
import fs from 'fs'
import path from 'path'

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
})

export default pool

export async function runMigrations() {
  // Ensure the target database exists before connecting to it
  await _ensureDatabase()

  const sql = fs.readFileSync(
    path.join(process.cwd(), 'migrations', '001_init.sql'),
    'utf8'
  )
  const client = await pool.connect()
  try {
    await client.query(sql)
    console.log('[db] migrations applied')
  } finally {
    client.release()
  }
}

async function _ensureDatabase() {
  const url = new URL(process.env.DATABASE_URL!)
  const dbName = url.pathname.slice(1)            // strip leading /

  // Connect to the default "postgres" maintenance database
  url.pathname = '/postgres'
  const { Pool: PgPool } = await import('pg')
  const adminPool = new PgPool({ connectionString: url.toString(), max: 1 })
  try {
    const { rows } = await adminPool.query(
      `SELECT 1 FROM pg_database WHERE datname = $1`, [dbName]
    )
    if (rows.length === 0) {
      // CREATE DATABASE cannot run inside a transaction — use simple query
      await adminPool.query(`CREATE DATABASE "${dbName}"`)
      console.log(`[db] created database "${dbName}"`)
    }
  } finally {
    await adminPool.end()
  }
}

// ── Upsert helpers ────────────────────────────────────────────────────────────

export async function upsertVehicle(equip: string, dev?: string) {
  await pool.query(
    `INSERT INTO vehicles (equip, dev, first_seen, last_seen)
     VALUES ($1, $2, NOW(), NOW())
     ON CONFLICT (equip) DO UPDATE
       SET last_seen = NOW(),
           dev = COALESCE(EXCLUDED.dev, vehicles.dev)`,
    [equip, dev ?? null]
  )
}

export async function insertGps(equip: string, p: GpsPayload) {
  await pool.query(
    `INSERT INTO gps_records
       (time, equip, fix, sat, lat, lng, spd, alt, hdop, device_ts)
     VALUES (NOW(), $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [equip, p.fix ?? null, p.sat ?? null, p.lat, p.lng,
     p.spd ?? null, p.alt ?? null, p.hdop ?? null, p.ts ?? null]
  )
}

export async function insertCan(equip: string, p: CanPayload) {
  await pool.query(
    `INSERT INTO can_records
       (time, equip, rpm, atorq, dtorq, tm, load_pct, ped, is_on, fr, th,
        ct, ft, ic, op, rp, bp, ip, it, adp, bv, wf, es, device_ts)
     VALUES (NOW(), $1,
       $2,$3,$4,$5,$6,$7,$8,$9,$10,
       $11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
    [
      equip,
      p.rpm ?? null, p.atorq ?? null, p.dtorq ?? null, p.tm ?? null,
      p.load ?? null, p.ped ?? null, p.is ?? null, p.fr ?? null, p.th ?? null,
      p.ct ?? null, p.ft ?? null, p.ic ?? null, p.op ?? null, p.rp ?? null,
      p.bp ?? null, p.ip ?? null, p.it ?? null, p.adp ?? null, p.bv ?? null,
      p.wf ?? null, p.es ?? null, p.ts ?? null,
    ]
  )
}

export async function insertStatus(equip: string, p: StatusPayload) {
  await pool.query(
    `INSERT INTO status_records (time, equip, dev, rssi, gprs, pgns, device_ts)
     VALUES (NOW(), $1, $2, $3, $4, $5, $6)`,
    [equip, p.dev ?? null, p.rssi ?? null, p.gprs ?? null, p.pgns ?? null, p.ts ?? null]
  )
}

// ── Payload types ─────────────────────────────────────────────────────────────

export interface GpsPayload {
  fix?: number; sat?: number; lat: number; lng: number
  spd?: number; alt?: number; hdop?: number; ts?: number
}

export interface CanPayload {
  rpm?: number; atorq?: number; dtorq?: number; tm?: number; load?: number
  ped?: number; is?: number; fr?: number; th?: number; ct?: number
  ft?: number; ic?: number; op?: number; rp?: number; bp?: number
  ip?: number; it?: number; adp?: number; bv?: number; wf?: number
  es?: number; ts?: number
}

export interface StatusPayload {
  dev?: string; eq?: string; rssi?: number; gprs?: boolean
  pgns?: string; ts?: number
}
