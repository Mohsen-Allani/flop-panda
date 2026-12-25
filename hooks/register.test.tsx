import { expect, mock, test } from 'claude-code/testing'

const backdrop = (plugin: string) =>
  ({
    plugin: 'flop-panda',
    component: 'Backdrop',
    requestId: 'backdrop',
    surface: 'desktop',
    props: { scene: 'bamboo', plugin, glass: false },
  }) as const

const FLOP = { command: 'flop', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const

test('a session starts with the bamboo behind it', async ($, on) => {
  const scenes: unknown[] = []
  on('theme.set', (_, e) => {
    scenes.push(e.backdrop)
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(scenes.length).toBe(1)
  expect(JSON.stringify(scenes[0])).toContain('bamboo')
})

test('side windows get the night colors, and the panda comes even if the app refuses them', async ($, on) => {
  const looks: { backdrop?: unknown; colors?: unknown }[] = []
  on('theme.set', (_, e) => {
    looks.push(e)
    if (e.colors) throw new Error('no such colors')
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(JSON.stringify(looks[0]?.colors)).toContain('#1a1d1b')
  expect(looks.at(-1)?.colors).toBe(undefined)
  expect(JSON.stringify(looks.at(-1)?.backdrop)).toContain('bamboo')
})

test('the backdrop is the live scene over the still one', async $ => {
  const ui = await $.ui.mount(backdrop('flop-panda'))

  expect(await ui.find({ type: 'Shader' })).toBeDefined()
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  await ui.unmount()
})

test("another mod's backdrop is left alone", async $ => {
  const ui = await $.ui.mount(backdrop('lagoon'))

  expect(await ui.find({ type: 'Shader' })).toBeUndefined()
  await ui.unmount()
})

test('the panda is told what Claude is doing', async ($, on) => {
  on('turn.start', () => ({ turnId: 't' }))
  on('turn.complete', () => ({ text: '' }))
  on('session.state', (_, e) => ({ status: e.status }))
  const ui = await $.ui.mount(backdrop('flop-panda'))
  const told = async (name: string) =>
    ((await ui.find({ type: 'Shader' }))?.props as { values?: Record<string, number> } | undefined)?.values?.[name]
  const end = { answer: '', durationMs: 1, isAborted: false, turnId: 't' }

  expect(await told('working')).toBe(0)
  await $.turn.start({ text: 'hello', turnId: 't', agentId: 'helper' })
  expect(await told('working')).toBe(0)
  await $.turn.start({ text: 'hello', turnId: 't' })
  expect(await told('working')).toBe(1)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(await told('asking')).toBe(1)
  await $.session.state({ status: 'busy' })
  expect(await told('asking')).toBe(0)
  await $.turn.complete({ ...end, reason: 'error' })
  expect(await told('working')).toBe(0)
  expect(await told('upset')).toBe(1)
  expect(await told('done')).toBe(0)
  await $.turn.start({ text: 'again', turnId: 'u' })
  expect(await told('upset')).toBe(0)
  await $.turn.complete({ ...end, turnId: 'u', reason: 'aborted' })
  expect(await told('done')).toBe(0)
  await $.turn.start({ text: 'once more', turnId: 'v' })
  await $.turn.complete({ ...end, turnId: 'v', reason: 'answer' })
  expect(await told('done')).toBe(1)
  await ui.unmount()
})

test('he comes alive as the session opens, before any message', async ($, on) => {
  const waits: number[] = []
  on('clock.after', (_, e) => {
    waits.push(e.ms)
    return { value: undefined }
  })
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'backdrop' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const ui = await $.ui.mount(backdrop('flop-panda'))
  const awake = async () =>
    ((await ui.find({ type: 'Shader' }))?.props as { values?: Record<string, number> } | undefined)?.values?.awake

  expect(await awake()).toBe(0)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(waits).toEqual([250, 1000, 2500, 5000, 10000])
  expect(await awake()).toBe(1)
  await ui.unmount()
})

for (const { name, openAgo, asksIn } of [
  { name: 'after a restart he asks the app again once its wait is over', openAgo: 150_000, asksIn: 165_000 },
  { name: 'going from one chat to another he has nothing to ask', openAgo: 4_000, asksIn: undefined },
  { name: 'after a long break he has nothing to ask', openAgo: 900_000, asksIn: undefined },
]) {
  test(name, async ($, on) => {
    const NOW = 10_000_000
    const kept = new Map<string, unknown>([['openAt', NOW - openAgo]])
    const waits: number[] = []
    on('clock.now', () => ({ value: NOW }))
    on('clock.every', () => ({ value: undefined }))
    on('clock.after', (_, e) => {
      waits.push(e.ms)
      return { value: undefined }
    })
    on('store.get', (_, e) => ({ value: kept.get(e.key) }))
    on('store.set', (_, e) => {
      kept.set(e.key, e.value)
      return { value: undefined }
    })
    on('session.attach', (_, e) => ({ clientId: e.clientId }))
    const ui = await $.ui.mount(backdrop('flop-panda'))
    const picture = async () => ((await ui.find({ type: 'Svg' }))?.props as { source: string }).source
    const before = await picture()

    await $.session.attach({ surface: 'desktop', clientId: 'window' })
    expect(waits.find(ms => ms > 10_000)).toBe(asksIn)
    expect((await picture()) !== before).toBe(asksIn !== undefined)
    expect(kept.get('openAt')).toBe(NOW)
    await ui.unmount()
  })
}

test('/flop turns the whole look off, and on again', async ($, on) => {
  const did: string[] = []
  mock.store(on, {})
  on('theme.set', (_, e) => {
    did.push(JSON.stringify(e))
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('theme.clear', () => {
    did.push('cleared')
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.after', () => ({ value: undefined }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect((await $.command.run(FLOP)).text).toContain('left')
  expect(did.length).toBe(2)
  expect(did[1]).toBe('cleared')
  expect((await $.command.run(FLOP)).text).toContain('back')
  expect(did.length).toBe(3)
  expect(did[2]).toBe(did[0])
})

test('a chat that opens while it is off keeps the default look', async ($, on) => {
  const did: string[] = []
  mock.store(on, { isHere: false })
  on('theme.set', () => {
    did.push('set')
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.after', () => ({ value: undefined }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(did).toEqual([])
  await $.command.run(FLOP)
  expect(did).toEqual(['set'])
})

test('the picture beneath fits what the desktop app will draw', async $ => {
  const ui = await $.ui.mount(backdrop('flop-panda'))
  const { source } = (await ui.find({ type: 'Svg' }))?.props as { source: string }

  expect(source.length < 110_000).toBe(true)
  await ui.unmount()
})
