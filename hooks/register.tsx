import type { EngineInterface, Register } from 'claude-code'

import { PANDA, drawPanda } from './panda/index'

// When to redraw after a session opens or a window joins it, in milliseconds. The
// window can take a few seconds to be ready for the live scene, and asks for it only
// on a redraw.
const WAKE_AT = [250, 1000, 2500, 5000, 10000]

// False once he is sent away with /flop: Claude's own look.
let isHere = true

// What he is told: 1 while it's so, else 0. `awake` climbs to 1 as he is shown.
export type Mood = { working: number; asking: number; upset: number; done: number; awake: number }
let mood: Mood = { working: 0, asking: 0, upset: 0, done: 0, awake: 0 }

// The app draws the whole theme again for this, so only when something changed.
const tell = ($: EngineInterface, news: Partial<Mood>) => {
  const next = { ...mood, ...news }
  if (JSON.stringify(next) === JSON.stringify(mood)) return
  mood = next
  if (isHere) $.ui.invalidate('ui.render')
}

const wake = ($: EngineInterface) => {
  WAKE_AT.forEach((ms, i) => {
    $.clock.after(ms, () => {
      mood = { ...mood, awake: (i + 1) / WAKE_AT.length }
      $.ui.invalidate('ui.render')
    })
  })
}

// When Claude closes without a goodbye, as when Windows restarts, the app plays no live
// scene until 5 minutes after the last one, and a chat opened in that time keeps the
// still picture. So the mod notes that Claude is open, and after a gap in the notes it
// asks again once the wait is over: a changed picture makes the app start afresh.
const APP_WAIT = 300_000
const NOTE_EVERY = 10_000
let isNoting = false
let isWaiting = false
let tries = 0

// The picture, its sky a hair taller at each try: nobody sees it, but the app does.
const SKY = '<rect width="100%" height="100%"'
const retouched = (still: string) => still.replace(SKY, SKY.replace('height="100%"', `height="${100 + tries / 10}%"`))

// The whole look. An app that can't take the colors still gets him.
const dress = async ($: EngineInterface) => {
  const { scene, tint, colors } = PANDA
  const look = {
    backdrop: { scene, glass: { blur: 0, tint, opacity: 0 } },
    overrideColorScheme: 'dark',
  } as const
  await $.theme.set({ ...look, colors }).catch(() => $.theme.set(look))
  wake($)
}

// `isHere` is kept for the next chats. The open ones look it up as they note that
// Claude is open, and change with it.
const lookUp = async ($: EngineInterface) => {
  const next = (await $.store.get('isHere')) !== false
  if (next === isHere) return
  isHere = next
  if (isHere) await dress($)
  else await $.theme.clear()
}

const noteOpen = async ($: EngineInterface) => $.store.set('openAt', await $.clock.now())

const askAgainAfterRestart = async ($: EngineInterface) => {
  const now = await $.clock.now()
  const openAt = Number((await $.store.get('openAt')) ?? 0)
  const away = now - openAt
  if (away > 1.5 * NOTE_EVERY && away < APP_WAIT) await $.store.set('waitUntil', openAt + APP_WAIT)
  const waitUntil = Number((await $.store.get('waitUntil')) ?? 0)
  if (waitUntil > now && !isWaiting) {
    isWaiting = true
    // The last scene may have played until just before the next note.
    $.clock.after(waitUntil - now + 1.5 * NOTE_EVERY, () => {
      isWaiting = false
      tries += 1
      $.ui.invalidate('ui.render')
    })
  }

  await noteOpen($)
  if (!isNoting) {
    isNoting = true
    $.clock.every(NOTE_EVERY, async () => {
      await noteOpen($)
      await lookUp($)
    })
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // He comes if this can't be looked up. A chat that starts without him has nothing
    // to clear.
    isHere = await $.store.get('isHere').then(kept => kept !== false, () => true)
    if (isHere) await dress($)
    await $.command.register({ name: 'flop', description: 'Send Flop away, or call him back', immediate: true })

    return next(e)
  })

  on('command.run', { command: 'flop' }, async $ => {
    await $.store.set('isHere', !isHere)
    await lookUp($)

    return {
      text: isHere
        ? 'Flop is back. Type /flop to send him away.'
        : 'Flop left, and so did his night. Type /flop to call him back.',
    }
  })

  on('session.attach', { surface: 'desktop' }, async ($, e, next) => {
    if (isHere) wake($)
    await askAgainAfterRestart($)

    return next(e)
  })

  on('session.state', ($, e, next) => {
    tell($, { asking: e.status === 'waiting' ? 1 : 0 })

    return next(e)
  })

  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) tell($, { working: 1, upset: 0, done: 0 })

    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    if (e.agentId === undefined) {
      tell($, { working: 0, upset: e.reason === 'error' ? 1 : 0, done: e.reason === 'answer' ? 1 : 0 })
    }

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== 'flop-panda') return next(e)

    return drawPanda($, e, mood, retouched(PANDA.still))
  })
}
