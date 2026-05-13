import mqtt from 'mqtt'
import { upsertVehicle, insertGps, insertCan, insertStatus } from './db'
import type { GpsPayload, CanPayload, StatusPayload } from './db'

const BROKER_URL = process.env.MQTT_BROKER_URL ?? 'ws://192.168.100.44:9001/mqtt'

// SPN → CanPayload field mapping (mirrors Python SPN_NAMES table)
const SPN_TO_FIELD: Record<number, keyof CanPayload> = {
  190:  'rpm',   // EngSpeed
  513:  'atorq', // ActualEngPercentTorque
  512:  'dtorq', // DriversDemandEngPercentTorque
  899:  'tm',    // EngTorqueMode
  91:   'ped',   // AccelPedalPos1
  92:   'load',  // EngPercentLoadAtCurrentSpeed
  183:  'fr',    // EngFuelRate
  175:  'th',    // EngOilTemp1
  110:  'ct',    // EngCoolantTemp
  174:  'ft',    // EngFuelTemp1
  102:  'ip',    // EngIntakeManifold1Press
  105:  'it',    // EngIntakeManifold1Temp
  100:  'op',    // EngOilPress
  1716: 'rp',    // ActualRetarderPercentTorque
  108:  'bp',    // BarometricPress
  974:  'adp',   // RemoteAccelPedalPos
  168:  'bv',    // BatteryPotential_PowerInput1
  975:  'wf',    // EstPercentFanSpeed
}

function decodeBinaryCanPacket(buf: Buffer): (CanPayload & { tsDeltaMs: number }) | null {
  if (buf.length < 4) return null

  const tsDeltaMs = buf.readUInt16BE(1)
  const sigCount  = buf.readUInt8(3)
  const expected  = 4 + sigCount * 6
  if (buf.length < expected) return null

  const result: CanPayload & { tsDeltaMs: number } = {
    ts: Date.now(), // wall-clock reception time (epoch ms) stored as device_ts
    tsDeltaMs,
  }

  for (let i = 0; i < sigCount; i++) {
    const offset = 4 + i * 6
    const spn   = buf.readUInt16BE(offset)
    const value = buf.readFloatBE(offset + 2)

    if (Number.isNaN(value)) continue

    const field = SPN_TO_FIELD[spn]
    if (field) (result as Record<string, number>)[field] = value
  }

  return result
}

export function startMqttWorker() {
  const client = mqtt.connect(BROKER_URL, { reconnectPeriod: 5_000 })

  client.on('connect', () => {
    console.log('[mqtt] connected to', BROKER_URL)
    client.subscribe('Depa/+/GPS',      err => err && console.error('[mqtt] sub GPS', err))
    client.subscribe('Depa/+/CAN_DATA', err => err && console.error('[mqtt] sub CAN_DATA', err))
    client.subscribe('Depa/+/status',   err => err && console.error('[mqtt] sub status', err))
  })

  client.on('reconnect', () => console.log('[mqtt] reconnecting…'))
  client.on('error',     err => console.error('[mqtt] error', err))
  client.on('offline',   ()  => console.warn('[mqtt] offline'))

  client.on('message', async (topic, payload) => {
    const parts = topic.split('/')
    const equip = parts[1]
    const type  = parts[2]?.toUpperCase()

    try {
      if (type === 'GPS') {
        let data: Record<string, unknown>
        try { data = JSON.parse(payload.toString()) } catch { return }
        const gps = data as unknown as GpsPayload
        if (!gps.fix || gps.lat == null || gps.lng == null) return
        if ((gps.spd ?? 0) < 1) return
        await upsertVehicle(equip)
        await insertGps(equip, gps)

      } else if (type === 'CAN_DATA') {
        // Binary packet: 4-byte header + N × 6-byte (SPN uint16 BE + float32 BE)
        const can = decodeBinaryCanPacket(payload)
        if (!can) {
          console.warn('[mqtt] CAN_DATA: failed to decode binary packet', payload.length, 'bytes')
          return
        }
        const { tsDeltaMs, ...canFields } = can
        const rxTime = new Date(can.ts!).toISOString()
        console.log(
          `[mqtt] CAN_DATA [${equip}] ${payload.length}B  rx=${rxTime}  delta=${tsDeltaMs}ms →`,
          JSON.stringify(canFields)
        )
        await upsertVehicle(equip)
        await insertCan(equip, canFields)

      } else if (type === 'STATUS') {
        let data: Record<string, unknown>
        try { data = JSON.parse(payload.toString()) } catch { return }
        const s = data as unknown as StatusPayload
        await upsertVehicle(equip, s.dev)
        await insertStatus(equip, s)
      }
    } catch (err) {
      console.error(`[mqtt] db write error (${topic})`, err)
    }
  })

  return client
}
