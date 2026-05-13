import { NextRequest, NextResponse } from 'next/server'
import pool from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const equip = searchParams.get('equip')
  const from  = searchParams.get('from')
  const to    = searchParams.get('to')
  const limit = Math.min(Number(searchParams.get('limit') ?? 5000), 100_000)

  if (!equip) return NextResponse.json({ error: 'equip is required' }, { status: 400 })

  const fromTs = resolveTime(from) ?? new Date(Date.now() - 24 * 3600 * 1000)
  const toTs   = resolveTime(to)   ?? new Date()

  const { rows } = await pool.query(
    `SELECT time, lat, lng, spd, alt
     FROM gps_records
     WHERE equip = $1
       AND time >= $2
       AND time <= $3
       AND spd >= 0
     ORDER BY time ASC
     LIMIT $4`,
    [equip, fromTs, toTs, limit]
  )

  const trips = _segmentTrips(rows)
  return NextResponse.json(trips)
}

function _segmentTrips(points: any[]): any[] {
  if (points.length === 0) return []

  const trips: any[] = []
  let trip: any = null
  let stationary = 0
  let lastTime = 0

  for (const pt of points) {
    const speed = pt.spd ?? 0
    const t = new Date(pt.time).getTime()
    const timeDelta = lastTime ? (t - lastTime) / 1000 : 0
    lastTime = t

    if (speed > 1) {
      // Moving
      stationary = 0
      if (!trip) {
        trip = {
          start: pt.time,
          start_lat: pt.lat,
          start_lng: pt.lng,
          points: [pt],
          min_alt: pt.alt,
          max_alt: pt.alt,
          max_spd: speed,
          spd_sum: speed,
        }
      } else {
        trip.points.push(pt)
        trip.min_alt = Math.min(trip.min_alt, pt.alt)
        trip.max_alt = Math.max(trip.max_alt, pt.alt)
        trip.max_spd = Math.max(trip.max_spd, speed)
        trip.spd_sum += speed
      }
    } else {
      // Not moving
      if (trip) {
        stationary += timeDelta
        if (stationary > 180) {
          trip.end = points[points.indexOf(pt) - 1]?.time || pt.time
          trip.end_lat = points[points.indexOf(pt) - 1]?.lat || pt.lat
          trip.end_lng = points[points.indexOf(pt) - 1]?.lng || pt.lng
          _finishTrip(trip, trips)
          trip = null
          stationary = 0
        }
      }
    }
  }

  // Finalize last trip
  if (trip) {
    trip.end = points[points.length - 1].time
    trip.end_lat = points[points.length - 1].lat
    trip.end_lng = points[points.length - 1].lng
    _finishTrip(trip, trips)
  }

  return trips
}

function _finishTrip(trip: any, trips: any[]) {
  const pts = trip.points
  const dist = _calcDistance(pts)
  const duration_s = (new Date(trip.end).getTime() - new Date(trip.start).getTime()) / 1000
  const avg_spd = trip.spd_sum / pts.length

  trips.push({
    start: trip.start,
    end: trip.end,
    start_lat: trip.start_lat,
    start_lng: trip.start_lng,
    end_lat: trip.end_lat,
    end_lng: trip.end_lng,
    distance_m: Math.round(dist),
    duration_s: Math.round(duration_s),
    avg_spd: Math.round(avg_spd * 10) / 10,
    max_spd: Math.round(trip.max_spd * 10) / 10,
    points: pts,
  })
}

function _calcDistance(points: any[]): number {
  let dist = 0
  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1]
    const p2 = points[i]
    dist += _haversine(p1.lat, p1.lng, p2.lat, p2.lng)
  }
  return dist
}

function _haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371_000
  const φ1 = (lat1 * Math.PI) / 180
  const φ2 = (lat2 * Math.PI) / 180
  const Δφ = ((lat2 - lat1) * Math.PI) / 180
  const Δλ = ((lon2 - lon1) * Math.PI) / 180
  const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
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
