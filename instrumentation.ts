export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { runMigrations } = await import('./src/lib/db')
    const { startMqttWorker } = await import('./src/lib/mqtt-worker')
    await runMigrations()
    startMqttWorker()
  }
}
