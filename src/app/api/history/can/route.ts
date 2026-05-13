import { NextRequest, NextResponse } from 'next/server'
import pool from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const equip = searchParams.get('equip')
  const from  = searchParams.get('from')
  const to    = searchParams.get('to')
  const limit = Math.min(Number(searchParams.get('limit') ?? 500), 100_000)

  if (!equip) return NextResponse.json({ error: 'equip is required' }, { status: 400 })

  const fromTs = resolveTime(from) ?? new Date(Date.now() - 24 * 3600 * 1000)
  const toTs   = resolveTime(to)   ?? new Date()

  const { rows } = await pool.query(
    `SELECT time, rpm, atorq, dtorq, tm, load_pct, ped, is_on, fr, th,
            ct, ft, ic, op, rp, bp, ip, it, adp, bv, wf, es, device_ts
     FROM can_records
     WHERE equip = $1
       AND time >= $2
       AND time <= $3
     ORDER BY time ASC
     LIMIT $4`,
    [equip, fromTs, toTs, limit]
  )

  return NextResponse.json(rows)
}

function resolveTime(val: string | null): Date | null {
  if (!val) return null
  const relative = val.match(/^-(\d+)(h|d|m)$/)
  if (relative) {
    const n = Number(relative[1])
    const unit = relative[2]
    const ms = unit === 'h' ? n * 3600_000
             : unit === 'd' ? n * 86400_000
             : n * 60_000
    return new Date(Date.now() - ms)
  }
  const d = new Date(val)
  return isNaN(d.getTime()) ? null : d
}
