import { NextResponse } from 'next/server'
import pool from '@/lib/db'

export async function GET() {
  const { rows } = await pool.query(
    `SELECT equip, dev, first_seen, last_seen
     FROM vehicles
     ORDER BY last_seen DESC`
  )
  return NextResponse.json(rows)
}
