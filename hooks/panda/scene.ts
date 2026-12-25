import {
  PI, abs, atan, buffer, clamp, composer, cos, dt, exp, floor, fract, length, max, min, mix, mod,
  picture, pointers, px, shader, shapes, sign, sin, size, smoothstep, sqrt, still, time, values, vec2,
  vec3, vec4,
} from 'claude-code/shader'
import type { Buffer, vec2 as Vec2, vec3 as Vec3 } from 'claude-code/shader'

// The night, the mountains and the grove are the Svg in still.ts, which is there
// from the first moment. This draws only what moves, so it's quick to start.

const claude = values({ working: [0, 1], asking: [0, 1], upset: [0, 1], done: [0, 1], awake: [0, 1] })

// The rows of `world`, one texel each.
const BODY = 0 // x, height above the ground, and the speed of each
const POSE = 1 // how much he grips the stalk, how much he hangs, tilt, tilt speed
const MIND = 2 // what he's doing, for how long, steps taken, seconds since anything happened
const GRAB = 3 // where he was picked up, seconds held, how far he was carried
const EYES = 4 // where he looks, whether Claude was working
const PLACE = 5 // ground, home, scale, the stalk's foot
const JELLY = 6 // squash and its speed, how far his ears trail and their speed
const HEART = 7 // happy for, anger, seconds since hearts rose, cheering for
const VIEW = 8 // the side he shows, the side he's turning to, how far he's turned, whether that's down or up
const STALK = 9 // bend and its speed, seconds since he said hello, 1 once all is set
const HAND = 10 // the pointer, the gust it leaves and the gust's speed
const SOFT = 11 // eased: cuddled, cross, arms up, sleepy
const LEAF = 12 // three falling leaves: x, height, seconds on the ground (below 0, on his head), age

const FLY = 15 // the firefly: where it is and its speed
const QUIET = 16 // seconds since the pointer moved, how far he has sat down, how bright the firefly is, how high he's raised
const LIFE = 17 // what he's busy with, when it began and when it ends, how many things he has done
const AIR = 18 // the time last frame, how much the breeze blows, when a hand was last near, seconds since a turn failed
const PAIN = 19 // how much it hurts, the hardest he came down, how startled he is, 1 once he has hit the ground
const PROPS = 20 // how far the book is out, how tall the bamboo has grown, the last thing he did, where the sidebar ends
const CHUTE = 21 // how far his parachute is open, 1 when this throw gets one
const FIVE = 22 // 1 while a hand rests here, the side of him it's on, when he last clapped it, 1 once he has

// What he can be busy with. The app stops drawing once nothing has moved for 90
// frames, so each of these moves in short bursts and he holds quite still between.
const RESTS = 0
const LOOKS = 1
const YAWNS = 2
const PATS = 3
const READS = 4
const STROLLS = 5
const SNACKS = 6
const NAPS = 7
const WAVES = 8
const ASKS = 9
const PACES = 10
const PAGE = 20 // seconds he spends on a page
const BREATH = 60 // seconds from one deep breath to the next, asleep

const WALKS = 0
const CLIMBS = 1
const HELD = 2
const FALLS = 3
const LIES = 4
const SULKS = 5
const HURTS = 6
const GLIDES = 7
const FIVES = 8
const HIGH = 320 // from up here he may pull his parachute
const REACH = 88 // how high his raised paw is
const HARD = 430 // coming down faster than this hurts

// The sides he shows.
const FRONT = 0
const LYING = 1
const BACK = 2

const PERCH = 104
const TALL = 222

// The rows of `touch`: what the pointers did this frame, and what he does about it.
const PRESS = 0 // pressed on him, pushed the stalk (which way), held down, on the window
const MOVE = 1 // where the hand is, how far it moved, how far across
const NEXT = 2 // what he does now, petted, poked, let go

// The multiplier is small, so every graphics chip agrees on the answer.
const hash = (n: number, k: number) => fract(sin(n * 12.9898 + k * 78.233) * 437.5453)
// The first nine are him, the rest what's around him: two buffers start sooner than one.
const row = (i: number) => (i < STALK ? panda.at(vec2(i, 0)) : world.at(vec2(i - STALK, 0)))
// Seconds he has been busy with this. The app skips time while he holds still, so this
// goes by the clock and never by adding up frames.
const busyFor = () => time - row(LIFE).y
const isBusyWith = (what: number) => row(LIFE).x === what
const breeze = () => smoothstep(0, 1, row(AIR).y)
const scaleNow = () => 0.78 * clamp(size.y / 850, 0.6, 1.7)
const bell = (x: number) => exp(-x * x)

// Halfway through lying down or getting up, both of his shapes are this one height.
const halfway = () => {
  const view = row(VIEW)
  return smoothstep(0, 0.5, view.z) * smoothstep(1, 0.5, view.z)
}
// How high the top of his head is.
const crownAt = () => {
  const k = halfway() * row(VIEW).w
  return (row(VIEW).x === 1 ? 43 * (1 + 0.25 * k) : 80 * (1 - 0.32 * k)) * (1 + row(JELLY).x)
}

// Where the stalk is at a height, across from its foot. It's never quite straight.
const lean = (h: number) =>
  5.5 * sin(h * 0.019) - 0.00055 * h * h + (row(STALK).x + 2.4 * breeze() * sin(time * 0.62)) * (h / 180) * (h / 180)

// The same for the thinner cane beside it.
const slim = (h: number) => -17 - 0.13 * h - 0.0011 * h * h + 0.55 * (lean(h) - 5.5 * sin(h * 0.019))

const touch = buffer({ size: [3, 1], float: 32, filter: 'nearest' }, p => {
  const me = p.cell.x
  const body = row(BODY)
  const mind = row(MIND)
  const grab = row(GRAB)
  const place = row(PLACE)
  const heart = row(HEART)
  const hand = row(HAND)
  const s = max(place.z, 0.01)
  const x = body.x
  const y = body.y
  const doing = mind.x
  const pain = row(PAIN)

  // The chat counts as part of the app, so the pointer counts wherever it is.
  let onHim = 0
  let onStalk = 0
  let isDown = 0
  let handX = hand.x
  let handY = hand.y
  let moved = 0
  let sweep = 0
  let seen = 0
  const tall = doing === LIES ? 26 : 42
  for (const q of pointers) {
    // A quick flick has left him by the time this frame is drawn, so a press counts
    // where it began.
    const at = q.age === 0 ? q.was : q.at
    if (q.down > 0.5 && q.age === 0) {
      const h = (at.y - place.x) / s
      if (length(vec2((at.x - x) / (doing === LIES ? 1.35 : 1), at.y - place.x - y - tall * s)) < 50 * s) onHim = 1
      else if (h > 0 && h < TALL && abs(at.x - place.w - lean(h) * s) < 20 * s) onStalk = sign(place.w - at.x + 0.01)
    }
    if (q.gone === 0) {
      if (q.down > 0.5) isDown = 1
      const step = length(vec2(at - q.was))
      if (seen < 0.5 || step > moved) {
        handX = at.x
        handY = at.y
        moved = step
        sweep = at.x - q.was.x
      }
      seen = 1
    }
  }

  const clings = place.w + lean(y / s) * s
  const isHeld = onHim > 0.5 || (doing === HELD && isDown > 0.5)
  const letGo = doing === HELD && isDown < 0.5
  const wasPoke = letGo && grab.w < 8 && grab.z < 0.4
  const atStalk = abs(x - clings) < 5 * s
  const overHead = abs(handX - x) < 38 * s && abs(handY - place.x - y - (tall + 12) * s) < 32 * s
  const isPetted = seen > 0.5 && moved > 0.4 && overHead && !isHeld && doing !== HELD

  let now = doing
  // A hand that has rested near him a while gets a high five.
  const five = row(FIVE)
  const life = row(LIFE)
  const handUp = (handY - place.x) / s
  const isAsked =
    five.x > 0.5 && five.w < 0.5 && isDown < 0.5 && row(QUIET).x > 2.8 && time - five.z > 12 && heart.w <= 0 && heart.y < 1 &&
    claude.asking < 0.5 && !isBusyWith(NAPS) && life.w > 0.5 && y <= 0 && handUp > 24 && handUp < 290 && abs(handX - x) < 240 * s &&
    (abs(handX - x) > 40 * s || handUp > 96)

  if (isHeld) now = HELD
  else if (letGo) {
    // Let go beside the bamboo, he catches hold of it.
    now = abs(x - clings) < 24 * s && y > 16 * s && y < 190 * s && abs(body.z) < 420 ? CLIMBS : FALLS
  } else if (doing === GLIDES) {
    if (y <= 0) now = WALKS
  } else if (doing === FIVES) {
    // If the hand goes away before he jumps, he lets it be.
    if (y <= 0 && (five.w > 0.5 || moved > 2 || mind.y > 6)) now = WALKS
  } else if (doing === FALLS && row(CHUTE).y > 0.5 && y > HIGH * s && y < size.y - place.x - 170 * s && body.w < -30 * s) {
    // Once there's room above him for it to open.
    now = GLIDES
  } else if (doing === FALLS) {
    if (y <= 0 && abs(body.w) < 70 * s) now = pain.y > HARD ? HURTS : WALKS
  } else if (doing === HURTS) {
    // A stroke on the head makes it better sooner.
    if (mind.y > (isPetted ? 0.2 : 0.3 + min(0.3, (pain.y - HARD) / 1200))) now = WALKS
  } else if (doing === WALKS) {
    if (heart.y >= 3 && y <= 0) now = SULKS
    else if (isBusyWith(SNACKS) && atStalk && y <= 0) now = CLIMBS
    else if (isBusyWith(NAPS) && abs(x - place.y) < 4 * s) now = LIES
    else if (isAsked) now = FIVES
  } else if (doing === CLIMBS) {
    if (!isBusyWith(SNACKS) && y <= 0) now = WALKS
  } else if (doing === LIES) {
    if (!isBusyWith(NAPS)) now = WALKS
  } else if (heart.y < 1) now = WALKS

  if (me === PRESS) return vec4(onHim, onStalk, isDown, seen)
  if (me === MOVE) return vec4(handX, handY, moved, sweep)
  return vec4(now, isPetted ? 1 : 0, wasPoke ? 1 : 0, letGo ? 1 : 0)
})

// What both halves of his life are worked out from, once a frame.
const moment = () => {
  const body = row(BODY)
  const pose = row(POSE)
  const mind = row(MIND)
  const grab = row(GRAB)
  const eyes = row(EYES)
  const place = row(PLACE)
  const jelly = row(JELLY)
  const heart = row(HEART)
  const view = row(VIEW)
  const stalk = row(STALK)
  const hand = row(HAND)
  const soft = row(SOFT)

  // He lives against the window's right side, with his bamboo between him and
  // the text. His size and place match the resting panda in still.ts.
  const scale = scaleNow()
  const low = 0.1 * size.y
  // In a narrow window the message box reaches him, so he rises to stand on it.
  // Beside a side window the app cuts a strip off a narrow chat's right side. There he
  // moves in and stands on the end of the message box, where he can be seen.
  const boxEnd = composer.z * size.x
  const boxWide = boxEnd - composer.x * size.x
  const strip = 0.1333 * size.x - 24
  // The app's own rule: it cuts when the chat, the box and a margin on both its sides,
  // is narrower than this.
  const margin = size.x - boxEnd - strip
  const isCut = boxWide > 1 && margin > 8 && boxWide + 2 * margin < 496 + 0.1333 * size.x
  const isTight = composer.y < 0.2 && (isCut || boxEnd > size.x - 100 * scale)
  const lift = isTight && stalk.z > 0.4 ? clamp(composer.w * size.y + 4, low, (isCut ? 0.4 : 0.24) * size.y) - low : 0
  const ground = low + row(QUIET).w
  // The chat's two sides. The message box sits in its middle, so where the sidebar ends
  // can be told from the box. He never goes past either.
  const rightEdge = isCut ? boxEnd + margin : size.x
  const leftEdge = composer.z > 0 ? max(0, composer.x * size.x - rightEdge + boxEnd) : row(PROPS).w
  const home = isCut && stalk.z > 0.4 ? boxEnd - 34 * scale : size.x - 56 * scale
  const foot = home - 52 * scale

  const s = place.z
  const isWorking = claude.working > 0.5
  const x = body.x
  const y = body.y
  const doing = mind.x
  const press = touch.at(vec2(PRESS, 0))
  const move = touch.at(vec2(MOVE, 0))
  const next = touch.at(vec2(NEXT, 0))
  const onHim = press.x
  const onStalk = press.y
  const isDown = press.z
  const seen = press.w
  const handX = move.x
  const handY = move.y
  const moved = move.z
  const sweep = move.w
  const now = next.x
  const isPetted = next.y > 0.5
  const wasPoke = next.z > 0.5
  const letGo = next.w > 0.5
  const isHeld = now === HELD
  const clings = place.w + lean(y / s) * s
  const isNew = now !== mind.x
  const life = row(LIFE)
  const air = row(AIR)
  const pain = row(PAIN)
  const props = row(PROPS)
  // Real seconds since the last frame, also after the app has skipped some.
  const tick = clamp(time - air.x, 0, 0.5)
  const isNear = seen > 0.5 && length(vec2(handX - x, handY - place.x - y - 40 * s)) < 170 * s
  // For a while after a turn that failed.
  const isHuffy = air.w > 0 && air.w < 9
  const face = now === LIES ? 1 : now === SULKS ? 2 : 0
  return {
    body, pose, mind, grab, eyes, place, jelly, heart, view, stalk, hand, soft, scale, lift, ground, home,
    foot, s, isWorking, x, y, doing, onHim, onStalk, isDown, seen, handX, handY, moved, sweep, now,
    isPetted, wasPoke, letGo, isHeld, clings, isNew, face, life, air, pain, props, tick, isNear, isHuffy, boxEnd, leftEdge, rightEdge,
  }
}

const him = (me: number) => {
  const {
    body, pose, mind, grab, eyes, place, jelly, heart, view, scale, ground, home, foot, s,
    isWorking, x, y, doing, onHim, seen, handX, handY, moved, now, isPetted, wasPoke, letGo, isHeld,
    clings, isNew, face, life, props, tick, isNear, isHuffy, leftEdge, rightEdge,
  } = moment()
  const what = life.x
  const five = row(FIVE)
  const wallL = leftEdge + 30 * s
  const wallR = max(wallL + 1, rightEdge - 28 * s)
  if (place.z === 0) {
    if (me === BODY) return vec4(home, 0, 0, 0)
    if (me === PLACE) return vec4(ground, home, scale, foot)
    if (me === HEART) return vec4(0, 0, 9, 0)
    if (me === VIEW) return vec4(0, 0, 1, 0)
    return vec4(0)
  }
  if (me === BODY) {
    if (now === HELD) {
      const toX = clamp(handX + (onHim > 0.5 ? x - handX : grab.x), wallL, wallR)
      const toY = clamp(handY - place.x + (onHim > 0.5 ? y + place.x - handY : grab.y), 0, size.y - place.x - 60 * s)
      const ease = 1 - exp(-20 * dt)
      const nx = mix(x, toX, ease)
      const ny = mix(y, toY, ease)
      const keep = min(1, dt * 14)
      const rate = 1 / max(dt, 0.004)
      return vec4(nx, ny, mix(body.z, (nx - x) * rate, keep), mix(body.w, (ny - y) * rate, keep))
    }
    if (now === CLIMBS) {
      const goal = what === SNACKS ? PERCH * s : 0
      // He pulls himself up hand over hand, and slides down.
      const pull = 0.25 + 1.5 * max(0, sin(mind.z)) * max(0, sin(mind.z))
      const want = goal > y + 0.5 ? 40 * s * pull : goal < y - 0.5 ? -min(120 * s, 30 * s + (y - goal) * 4) : 0
      const vy = body.w + (want - body.w) * min(1, dt * 14)
      const ny = goal > y ? min(goal, y + vy * dt) : max(goal, y + vy * dt)
      return vec4(mix(x, clings, min(1, dt * 12)), max(0, ny), 0, vy)
    }
    let vx = body.z
    let vy = body.w - (now === FALLS ? 1300 : 900) * s * dt
    if (letGo) {
      vx = clamp(vx, -900, 900)
      vy = clamp(vy, -700, 950)
      if (wasPoke) vx = 0
    }
    let ny = y + vy * dt
    let nx = x + vx * dt
    const isDownNow = ny <= 0
    if (now === FALLS) {
      vx *= exp(-0.9 * dt)
      if (isDownNow) {
        ny = 0
        vx *= 0.62
        vy = vy < -130 * s ? -0.42 * vy : 0
      }
      // Off the sidebar and the window's side he bounces like a ball.
      if (nx < wallL) vx = 0.72 * abs(vx) + 40 * s
      if (nx > wallR) vx = -0.72 * abs(vx) - 40 * s
      nx = clamp(nx, wallL, wallR)
      const roof = size.y - place.x - 84 * s
      if (ny > roof && vy > 0) vy = -0.3 * vy
      return vec4(nx, ny, vx, vy)
    }
    if (now === GLIDES) {
      // Under the parachute he drifts home, lower and lower.
      const far = place.y - x
      vx = body.z + (clamp(far * 0.9, -230 * s, 230 * s) + 26 * s * sin(time * 1.9) - body.z) * min(1, dt * 1.8)
      vy = body.w + (-mix(120, 72, smoothstep(60, 420, abs(far) / s)) * s - body.w) * min(1, dt * 5)
      return vec4(clamp(x + vx * dt, wallL, wallR), max(0, y + vy * dt), vx, vy)
    }
    if (now === FIVES) {
      const to = clamp(handX - five.y * mix(47, 31, smoothstep(56, 92, (handY - place.x) / s)) * s, wallL, wallR) - x
      const isThere = abs(to) < 8 * s
      vx += (clamp(to * 7, -190 * s, 190 * s) - vx) * min(1, dt * 9)
      if (isDownNow) {
        ny = 0
        vy = 0
        // Just high enough for his paw to meet the hand.
        if (isThere && five.w < 0.5 && mind.y > 0.3) vy = sqrt(1800 * s * max(12 * s, handY - place.x - REACH * s))
      }
      return vec4(x + vx * dt, ny, vx, vy)
    }
    let goal = what === SNACKS ? place.w : place.y
    const t = busyFor()
    if (what === STROLLS && t < 4.4) goal = place.y - (96 + 60 * hash(life.w, 71)) * s
    // Up and down on the far side of the bamboo, with a stop at each end.
    if (what === PACES && t < 18.4) goal = place.y - (t < 6.4 || mod(t - 6.4, 8) > 4 ? 164 : 84) * s
    const away = goal - x
    let want = 0
    // Only a long way home is worth running, and then all the way. Otherwise he takes his time, and bored he dawdles.
    const isAmbling = what === STROLLS || (what === RESTS && (props.z === STROLLS || props.z === PACES))
    const top = abs(away) > (abs(body.z) > 120 * s ? 40 : 230) * s ? 250 : what === PACES ? 32 : isAmbling ? 44 : 84
    if (now === WALKS && heart.w <= 0) want = sign(away) * min(abs(away) * 4.6, top * s)
    vx += (want - vx) * min(1, dt * (now === WALKS ? 7 : 12))
    if (isDownNow) {
      ny = 0
      vy = 0
      if (now === WALKS && heart.w > 0.25) vy = 215 * s
    }
    return vec4(x + vx * dt, ny, vx, vy)
  }
  if (me === POSE) {
    const quick = 1 - exp(-11 * dt)
    let to = 0
    if (now === HELD) to = clamp(-body.z * 0.0011, -0.8, 0.8)
    if (now === FALLS) to = clamp(-body.z * 0.0006, -0.4, 0.4)
    if (now === GLIDES) to = clamp(-body.z * 0.0009, -0.2, 0.2) + 0.09 * sin(time * 1.9 + 1)
    if (now === CLIMBS) to = -(lean(y / s + 34) - lean(y / s + 6)) / 28
    const turn = pose.w + ((to - pose.z) * 150 - pose.w * 11) * dt
    const hang = now === HELD ? 1 : now === GLIDES ? 0.9 : now === FALLS && y > 6 * s ? 0.8 : 0
    return vec4(mix(pose.x, now === CLIMBS ? 1 : 0, quick), mix(pose.y, hang, quick), pose.z + turn * dt, turn)
  }
  if (me === MIND) {
    const fast = abs(body.z) / s
    const pace = now === WALKS || now === FIVES ? min(32, fast * (fast > 60 ? 0.23 : 0.15)) : now === CLIMBS && what === SNACKS && y < (PERCH - 1) * s ? 5.4 : 0
    let calm = mind.w + tick
    if (isHeld || letGo || heart.w > 0 || isHuffy || (isPetted && now !== LIES)) calm = 0
    // A hand moving near keeps him up. Asleep, a slow one may pet him; a quick one wakes him.
    if (isNear && moved > (now === LIES ? 160 * s * dt : 0.4)) calm = 0
    if (now === FALLS || now === HURTS || now === SULKS || now === GLIDES || now === FIVES) calm = 0
    return vec4(now, isNew ? 0 : mind.y + tick, mind.z + pace * dt, calm)
  }
  if (me === GRAB) {
    if (onHim > 0.5) return vec4(x - handX, y + place.x - handY, 0, 0)
    if (now === HELD) return vec4(grab.x, grab.y, grab.z + dt, grab.w + moved)
    return vec4(0)
  }
  if (me === EYES) {
    // He follows your hand, and the firefly when your hand rests.
    const fly = row(FLY)
    const onHand = (seen > 0.5 && row(QUIET).x < 2.5) || now === FIVES
    const v = vec2((onHand ? handX : fly.x) - x, (onHand ? handY : fly.y) - place.x - y - 50 * s)
    let to = vec2(v / max(length(v), (onHand ? 90 : 60) * s))
    if (!onHand && row(QUIET).z < 0.3) to = vec2(0)
    const t = busyFor()
    if (what === LOOKS && !onHand) to = vec2(0.9 * (t < 1.7 ? -1 : t < 3.4 ? 1 : 0), t < 3.4 ? 0.35 : 0)
    if (what === READS && props.x > 0.5) {
      // Along the lines at the top of a page, then he takes it in. A hand gets a glance.
      const line = mod(t - 2, PAGE)
      to = vec2(line < 2 ? 0.5 * sin(line * 5.2) : 0, isNear && moved > 0.4 ? 0.2 : -1)
    }
    if (now === WALKS && abs(body.z) > 14 * s) to = vec2(clamp(body.z / (50 * s), -1, 1), 0)
    if (now === CLIMBS && y < (PERCH - 2) * s) to = vec2(0.1, what === SNACKS ? 0.9 : -0.7)
    if (what === PACES) to = vec2(clamp(body.z / (26 * s), -0.8, 0.8), abs(body.z) > 9 * s ? -0.7 : 0.5)
    if (now === GLIDES) to = vec2(clamp(body.z / (80 * s), -0.7, 0.7), -0.4)
    if (now === HURTS) to = vec2(0, -0.5)
    const ease = 1 - exp(-7 * dt)
    return vec4(mix(eyes.x, to.x, ease), mix(eyes.y, to.y, ease), isWorking ? 1 : 0, 0)
  }
  if (me === JELLY) {
    let kick = 0
    if (y > 0 && y + body.w * dt - 1300 * s * dt * dt <= 0 && now !== CLIMBS && now !== HELD) kick = clamp(body.w / s, -520, 0) * 0.0105
    if (wasPoke) kick = -4.6
    if (onHim > 0.5) kick = 2.6
    if (isNew && now === CLIMBS) kick = -2.6
    if (isNew && now === GLIDES) kick = 4
    if (now === FALLS && (x + body.z * dt < wallL || x + body.z * dt > wallR)) kick = min(5, abs(body.z) / s * 0.012)
    if (view.y !== face) kick = face === 1 || view.y === 1 ? -1 : -2.2
    if (isPetted) kick += 0.5 * sin(time * 11) * min(1, moved * 0.2)
    const v = jelly.y + kick + (-250 * jelly.x - 13 * jelly.y) * dt
    const drag = -clamp(body.z, -500, 500) * 0.0016 / s
    const w = jelly.w + ((drag - jelly.z) * 170 - 9 * jelly.w) * dt
    return vec4(clamp(jelly.x + v * dt, -0.42, 0.4), v, clamp(jelly.z + w * dt, -1, 1), w)
  }
  if (me === HEART) {
    let happy = max(0, heart.x - dt)
    let anger = max(0, heart.y - tick * (now === SULKS ? 0.17 : 0.11))
    let love = now === HELD ? 9 : min(9, heart.z + dt)
    let cheer = heart.w
    if (wasPoke && now !== SULKS) anger = min(4.4, anger + 1.1)
    if (now === HELD && abs(body.z) > 620) anger = min(4.4, anger + dt * 1.6)
    if (isPetted) {
      anger = max(0, anger - dt * 2.4)
      if (now !== SULKS) happy = 0.9
      if (love > 2.6 && now !== SULKS) love = 0
    }
    if ((doing === SULKS || doing === HURTS) && now === WALKS && isPetted) happy = 1.8
    if ((doing === GLIDES && now === WALKS) || (now === FIVES && five.w > 0.5)) happy = 1
    // A cheer is for an answer, not for a turn that failed or was stopped.
    if (eyes.z > 0.5 && !isWorking && claude.done > 0.05) cheer = 2
    if (isWorking || claude.upset > 0.5) cheer = 0
    if (now === WALKS && cheer > 0) {
      if (cheer > 1.99) love = 0
      cheer = max(0, cheer - dt)
    }
    return vec4(happy, anger, love, cheer)
  }
  if (me === VIEW) {
    // Turning back midway carries on from the same shape.
    if (view.y !== face) return vec4(view.x, face, min(view.z, 1 - view.z), face === 1 || view.y === 1 ? 1 : 0)
    const t = min(1, view.z + dt / mix(0.3, 0.5, view.w))
    return vec4(t > 0.5 ? view.y : view.x, view.y, t, view.w)
  }
  const ease = min(1, dt * 5)
  // For a new home the bamboo sinks away here and grows again there: see PROPS.
  const isFar = abs(foot - place.w) > 40 * scale
  // If he's up on it, he climbs down first.
  if (isFar) return props.y > 0.01 || now === CLIMBS ? place : vec4(ground, home, scale, foot)
  return vec4(mix(place.x, ground, ease), mix(place.y, home, ease), scale, mix(place.w, foot, ease))
}

const around = (me: number) => {
  const {
    body, mind, place, heart, view, stalk, hand, soft, scale, lift, ground, home, s, isWorking, x, y,
    doing, onHim, onStalk, isDown, seen, handX, handY, moved, sweep, now, isPetted, letGo, isHeld, isNew,
    foot, eyes, life, air, pain, props, tick, isNear, isHuffy, boxEnd, leftEdge,
  } = moment()
  const five = row(FIVE)
  const what = life.x
  if (stalk.w === 0) {
    if (me === STALK) return vec4(0, 0, 0, 1)
    if (me === LEAF) return vec4(0, 0, 0, -40)
    if (me === FLY) return vec4(home - 60 * scale, ground + 130 * scale, 0, 0)
    if (me === QUIET) return vec4(9, 1, 0, 0)
    if (me === LIFE) return vec4(RESTS, time, time + 7, 0)
    if (me === AIR) return vec4(time, 0, time, 0)
    if (me === PAIN) return vec4(0)
    if (me === PROPS) return vec4(0, 1, 0, 0)
    if (me === CHUTE) return vec4(0)
    if (me === FIVE) return vec4(0, 1, -99, 0)
    if (me > LEAF) return vec4(0, 0, 0, -1000)
    return vec4(0)
  }
  if (me === STALK) {
    let kick = onStalk * 210
    const h = (handY - place.x) / s
    if (h > 8 && h < TALL && abs(handX - place.w - lean(h) * s) < 13 * s) kick += (clamp(sweep, -30, 30) / s) * 5 * (h / 180)
    if (isNew && now === CLIMBS && letGo) kick += clamp(body.z / s, -300, 300) * 0.5 + 60
    if (now === CLIMBS) kick += sin(mind.z) * 70 * dt
    const v = stalk.y + kick + (-95 * stalk.x - 3.4 * stalk.y) * dt
    return vec4(clamp(stalk.x + v * dt, -70, 70), v, claude.awake > 0.05 ? min(9, stalk.z + dt) : 0, 1)
  }
  if (me === LIFE) {
    const isFree = now === WALKS || now === CLIMBS || now === LIES
    const isHome = now === WALKS && y <= 0 && abs(x - place.y) < 5 * s && abs(body.z) < 12 * s
    // The last digits of the clock, so that no two chats go the same way.
    const luck = 97 * fract(time * 313.7)
    const r = hash(luck, 61)
    const more = hash(luck, 62)
    // Anything that happens to him, or a turn that starts or ends, comes first.
    if (!isFree || heart.w > 0 || isHuffy) return vec4(RESTS, time, time + 2.5, life.w)
    if (claude.asking > 0.5) return what === ASKS ? life : vec4(ASKS, time, time + 9999, life.w)
    if (what === ASKS) return vec4(RESTS, time, time + 1.5, life.w)
    if ((eyes.z > 0.5) !== isWorking) return vec4(RESTS, time, time + 1.2, life.w)
    if (abs(foot - place.w) > 40 * s) return vec4(RESTS, time, time + 4, life.w)
    if (what === NAPS && mind.w < 1) return vec4(RESTS, time, time + 3, life.w)
    // Back after a while away, you get a wave.
    if (what === RESTS && isHome && isNear && moved > 0.4 && time - air.z > 45) return vec4(WAVES, time, time + 2.3, life.w + 1)
    if (time < life.z) return life
    if (what === NAPS) return vec4(YAWNS, time, time + 3.6, life.w + 1)
    // With no hand about, he takes it easier, and so does the computer.
    const alone = row(QUIET).x
    const ease = alone < 10 ? 1 : alone < 40 ? 1.5 : isWorking ? 3 : 4.8
    if (what !== RESTS) return vec4(RESTS, time, time + (isWorking ? 9 + 9 * r : 11 + 10 * r) * ease, life.w)
    if (!isHome) return vec4(RESTS, time, time + 1, life.w)
    let next = r < 0.24 ? READS : r < 0.38 ? LOOKS : r < 0.48 ? YAWNS : r < 0.6 ? PATS : r < 0.72 ? STROLLS : r < 0.83 ? PACES : SNACKS
    if (isWorking) next = r < 0.38 ? READS : r < 0.56 ? SNACKS : r < 0.68 ? LOOKS : r < 0.78 ? STROLLS : r < 0.88 ? PACES : r < 0.95 ? PATS : YAWNS
    // No room to walk up and down in a narrow window. And never the same thing twice running.
    if ((next === STROLLS || next === PACES) && place.y - boxEnd < 170 * s) next = LOOKS
    if (next === props.z) next = next === READS ? SNACKS : next === LOOKS ? READS : LOOKS
    if (mind.w > (isWorking ? 170 : 60) && more > (isWorking ? 0.6 : alone > 180 ? 0 : 0.35)) next = NAPS
    const long = next === READS ? 5 + PAGE * (1 + floor(2 * more)) : next === SNACKS ? 16 : next === NAPS ? (isWorking ? 62 : 300) : next === STROLLS ? 9 : next === PACES ? 21.6 : next === LOOKS ? 4.4 : 3.6
    return vec4(next, time, time + long, life.w + 1)
  }
  if (me === AIR) {
    const isStirring = moved > 0.3 || what === LOOKS || what === STROLLS || what === PACES || what === YAWNS || what === PATS
    const upset = claude.upset > 0.5 ? min(99, air.w + tick) : 0
    return vec4(time, clamp(air.y + (isStirring ? 0.8 : -1.3) * dt, 0, 1), isNear && moved > 0.4 ? time : air.z, upset)
  }
  if (me === PAIN) {
    const isDrop = now === FALLS
    const speed = -body.w / s
    const hasHit = isDrop && (pain.w > 0.5 || (y <= 0 && doing === FALLS)) ? 1 : 0
    const hardest = isDrop ? (doing === FALLS ? max(pain.y, speed) : 0) : now === HURTS ? pain.y : 0
    const isSore = now === HURTS || (hasHit > 0.5 && hardest > HARD)
    const startle = onHim > 0.5 ? 1 : isDrop && speed > 260 && hasHit < 0.5 ? max(pain.z, 0.6) : max(0, pain.z - dt * 1.15)
    return vec4(clamp(pain.x + (isSore ? 9 : -5) * dt, 0, 1), hardest, startle, hasHit)
  }
  if (me === PROPS) {
    const left = life.z - time
    const isReading = what === READS && now === WALKS && left > 1.9 && busyFor() > 0.3
    const isInterrupted = !isReading && what !== READS
    const out = clamp(props.x + (isReading ? 0.62 : isInterrupted ? -2.6 : -0.62) * dt, 0, 1)
    const isMoving = abs(foot - place.w) > 40 * s && now !== CLIMBS
    return vec4(out, clamp(props.y + (isMoving ? -2.4 : 1.1) * dt, 0, 1), now === HELD || now === FALLS || now === FIVES ? RESTS : what === RESTS ? props.z : what, leftEdge)
  }
  if (me === CHUTE) {
    const luck = hash(97 * fract(time * 313.7), 81) < 0.6 ? 1 : 0
    return vec4(clamp(row(CHUTE).x + (now === GLIDES ? 2.8 : -3.4) * dt, 0, 1), letGo ? luck : now === FALLS ? row(CHUTE).y : 0, 0, 0)
  }
  if (me === FIVE) {
    // The app forgets a hand half a second after it stops, and at once when it leaves.
    const isHere = seen > 0.5 ? 1 : row(QUIET).x < 0.35 ? 0 : five.x
    const isClap = now === FIVES && five.w < 0.5 && y > 4 * s && body.w <= 60 * s
    if (isClap) return vec4(isHere, five.y, time, 1)
    // One he couldn't reach isn't jumped at again until it moves.
    const tried = moved > 2 && now !== FIVES ? 0 : doing === FIVES && now === WALKS ? 1 : five.w
    return vec4(isHere, now === FIVES ? five.y : sign(handX - x + 0.01), five.z, tried)
  }
  if (me === HAND) {
    const v = hand.w + clamp(sweep, -40, 40) * 0.09 + (-60 * hand.z - 4 * hand.w) * dt
    return vec4(handX, handY, clamp(hand.z + v * dt, -1, 1), v)
  }
  if (me === SOFT) {
    const ease = 1 - exp(-10 * dt)
    const isCross = (isHuffy || heart.y > 1.7) && heart.x <= 0 && now !== HURTS
    // A question gets a few waves, then one now and then.
    const asked = time - life.y
    const isUp = (heart.w > 0 && now === WALKS) || (what === ASKS && mod(asked, asked < 48 ? 16 : 64) < 2.7)
    return vec4(
      mix(soft.x, heart.x > 0 ? 1 : 0, ease),
      mix(soft.y, isCross ? 1 : 0, ease),
      mix(soft.z, isUp ? 1 : 0, ease),
      mix(soft.w, now === LIES && mind.y > 7 ? 1 : 0, min(1, tick * 2)),
    )
  }
  if (me === FLY) {
    const fly = row(FLY)
    // It wanders over the grass, comes to a hand that's near, and now and then
    // hovers over his head.
    let to = vec2(place.y + (-34 + 62 * sin(time * 0.31)) * s, place.x + (128 + 34 * sin(time * 0.47 + 1)) * s)
    if (what === LOOKS && busyFor() > 1.6) to = vec2(x + 3 * s, place.x + y + crownAt() * s + 9 * s)
    if (seen > 0.5 && row(QUIET).x < 6 && length(vec2(handX - place.y, handY - place.x - 90 * s)) < 210 * s) {
      to = vec2(handX + 20 * s * cos(time * 1.7), handY + (16 + 12 * sin(time * 1.7)) * s)
    }
    const pull = vec2(clamp(to.x - fly.x, -90, 90), clamp(to.y - fly.y, -90, 90))
    const vx = fly.z + (3.4 * pull.x - 2.6 * fly.z + 26 * s * sin(time * 2.7)) * dt
    const vy = fly.w + (3.4 * pull.y - 2.6 * fly.w + 30 * s * sin(time * 3.9 + 2)) * dt
    return vec4(fly.x + vx * dt, fly.y + vy * dt, vx, vy)
  }
  if (me === QUIET) {
    const quiet = row(QUIET)
    // The firefly shows itself when your hand is near, or on a short visit while
    // he waits. Otherwise it's dark, so nothing blinks beside the text.
    const isClose = seen > 0.5 && quiet.x < 5 && length(vec2(handX - place.y, handY - place.x - 90 * s)) < 210 * s
    const isOut = now === WALKS && !isPetted && isDown < 0.5 && (isClose || (what === LOOKS && time < life.z - 1))
    const isSeated = (now === WALKS && what !== PACES && y <= 0 && abs(body.z) < 9 * s && heart.w <= 0 && view.z >= 1) || (now === HURTS && mind.y > 0.1)
    return vec4(
      moved > 0.3 || isDown > 0.5 ? 0 : min(999, quiet.x + tick),
      mix(quiet.y, isSeated ? 1 : 0, 1 - exp((isSeated ? -8 : -22) * dt)),
      clamp(quiet.z + (isOut ? 0.9 : -1.5) * dt, 0, 1),
      quiet.w + clamp((lift - quiet.w) * 2.5, -40, 40) * dt,
    )
  }
  if (me >= LEAF) {
    const i = me - LEAF
    const leaf = row(me)
    const from = i === 0 ? 206 : i === 1 ? 148 : 176
    if (abs(onStalk) > 0.5 && leaf.w < 0) return vec4(0, 0, 0, -0.02 - 0.22 * i)
    if (leaf.w < -900) return leaf
    const age = leaf.w + (leaf.w < 0 || leaf.z > 0 ? tick : dt)
    if (age < 0) return vec4(leaf.xyz, age)
    // It waits for a breath of wind or a hand, so the picture can stay still till then.
    if (leaf.w < 0 && air.y < 0.3 && row(QUIET).x > 1) return vec4(leaf.xyz, -0.001)
    if (leaf.w < 0) return vec4(place.w + (lean(from) + (i === 1 ? 18 : -14)) * s, from * s, 0, 0.001)
    // On the ground it rests a while, then another is due.
    if (leaf.z > 0) {
      if (leaf.z > 6) return vec4(0, 0, 0, i === 0 ? -200 - 200 * hash(time, 3) : -1000)
      return vec4(leaf.x, 0, leaf.z + tick, age)
    }
    const top = y + crownAt() * s
    if (leaf.z < 0) {
      if (leaf.z < -9 || abs(body.z) > 30 * s || isHeld || y > 1 || now === SULKS) return vec4(leaf.x, top, 0, age)
      return vec4(mix(leaf.x, x + (view.x === 1 ? -11 : 4) * s, min(1, dt * 14)), top, leaf.z - dt, age)
    }
    const blown = bell(length(vec2(leaf.x - handX, leaf.y + place.x - handY)) / 60) * sweep * 0.35
    // One he shakes off slips past the side of his head, not down his face.
    const beside = leaf.x - x
    const isOnFace = leaf.y <= top && leaf.y > y && abs(beside) < 38 * s && doing !== HELD
    const slip = isOnFace ? (beside < -20 * s ? -1 : 1) * 240 * s * dt : 0
    const nx = leaf.x + slip + (30 * sin(age * 2.1 + i * 2) * s - 7) * dt + blown
    const ny = leaf.y - (30 + 14 * sin(age * 4.2 + i * 4)) * s * dt
    if (leaf.y > top && ny <= top && abs(nx - x) < 17 * s && (now === WALKS || now === LIES)) return vec4(nx, top, -0.01, age)
    if (ny <= 0) return vec4(nx, 0, 0.01, age)
    return vec4(nx, ny, 0, age)
  }
  return vec4(0)
}

const panda: Buffer = buffer({ size: [9, 1], float: 32, filter: 'nearest' }, p => him(p.cell.x))
const world: Buffer = buffer({ size: [14, 1], float: 32, filter: 'nearest' }, p => around(p.cell.x + STALK))

const INK = vec3(0.07, 0.065, 0.075)
// How much of a pixel is inside, at `d` from an edge.
const inside = (d: number, s: number) => clamp(0.5 - (d * s) / px, 0, 1)
// A color laid over what's painted so far, both premultiplied.
const laid = (under: number, rgb: Vec3, a: number) => {
  const c = vec4(under)
  return vec4(rgb * a + c.rgb * (1 - a), a + c.a * (1 - a))
}
// The corners of a box, for the four vertices of a strip.
const corner = (v: number, left: number, right: number, low: number, high: number) =>
  vec2(mix(left, right, mod(v, 2)), mix(low, high, floor(v / 2)))

const onScreen = (x: number, y: number) => vec2((x / size.x) * 2 - 1, (y / size.y) * 2 - 1)
const stick = (v: Vec2, ax: number, ay: number, bx: number, by: number) => {
  const ux = bx - ax
  const uy = by - ay
  const t = clamp(((v.x - ax) * ux + (v.y - ay) * uy) / max(0.001, ux * ux + uy * uy), 0, 1)
  return length(vec2(v.x - ax - ux * t, v.y - ay - uy * t))
}

// The dusk behind him, as still.ts has it, from the top down: a color, the height it
// starts to show at, and how far below that it's full.
const DUSK = [
  [0.1294, 0.1373, 0.1333, 360, 60],
  [0.1412, 0.149, 0.1451, 300, 60],
  [0.1608, 0.1686, 0.1647, 240, 60],
  [0.1529, 0.1647, 0.1608, 180, 50],
  [0.1255, 0.1333, 0.1294, 90, 40],
  [0.102, 0.1098, 0.1059, 50, 50],
  [0.098, 0.1059, 0.102, 0, 60],
] as const
// A clear patch of dusk over the resting panda of the picture beneath, in the same
// colors, so the living one can take his place unseen.
const open = picture(() => vec4(0))
const dusk = shapes(
  { count: 4, cover: 0.11, draw: 'strip' },
  v => {
    const s = scaleNow()
    const at = corner(v, -112, 110, -110, 282)
    return { at: onScreen(size.x + (at.x - 108) * s, 0.1 * size.y + at.y * s), a: vec4(at, 0, 0) }
  },
  spot => {
    const at = vec2(spot.a.xy)
    const a = smoothstep(-112, -100, at.x) * smoothstep(282, 270, at.y)
    let sky = vec3(0)
    for (const [r, g, b, above, gap] of DUSK) sky = vec3(mix(sky, vec3(r, g, b), above > 300 ? 1 : clamp((above - at.y) / gap, 0, 1)))
    // The moss at his feet fades here when he has moved in beside a side window.
    const isHere = smoothstep(40, 10, abs(row(PLACE).y - size.x + 56 * scaleNow()))
    const mossy = 0.8 * isHere * max(0, 1 - length(vec2((at.x - 26) / 100, (at.y - row(QUIET).w / scaleNow() + 5) / 30)))
    return vec4(vec3(mix(sky, vec3(0.2, 0.23, 0.18), mossy)) * a, a)
  },
)

// One leaf: its stem at (x, y), where it points, its size, and how near it is (0 to 1).
const leafShape = (v: number, x: number, y: number, turn: number, long: number, wide: number, near: number, curl: number, seen: number, blade: number) => {
  const along = mix(-3, long + 3, floor(v / 2))
  const side = mix(-1, 1, mod(v, 2)) * (wide + abs(curl) * long * 0.3 + 3)
  return {
    at: onScreen(x + along * cos(turn) - side * sin(turn), y + along * sin(turn) + side * cos(turn)),
    a: vec4(along, side, long, wide),
    b: vec4(near, curl, seen, blade),
  }
}
const leafPaint = (a: number, b: number) => {
  const v = vec4(a)
  const k = vec4(b)
  const t = clamp(v.x / v.z, 0, 1)
  const middle = k.y * v.z * (t * t - t)
  const off = v.y - middle
  const full = v.w * mix(sin(PI * t * (1.6 - 0.6 * t)) * (1 + 0.07 * sin(t * 23 + v.z)), sqrt(1 - t) * (1 - 0.35 * t), k.w)
  const d = max(abs(off) - full, max(-v.x, v.x - v.z))
  const blur = mix(3.2, 1, smoothstep(0, 0.5, k.x))
  const cover = clamp(0.5 - d / (px * blur), 0, 1) * k.z
  const wet = 0.5 + 0.5 * sin(t * 5 + v.z * 1.7)
  let c = vec3(mix(vec3(0.15, 0.168, 0.148), vec3(0.4, 0.49, 0.345), k.x))
  c = vec3(c * (0.86 + 0.16 * wet + 0.16 * smoothstep(-0.4, 0.8, off / max(full, 0.5))))
  c = vec3(c * (1 - 0.3 * k.x * bell(off / 0.7) * smoothstep(0.95, 0.6, t)))
  c = vec3(mix(c, vec3(0.09, 0.105, 0.09), 0.62 * smoothstep(0.55, 0.8, k.x) * smoothstep(-1.5, -0.4, d)))
  return vec4(c * cover, cover)
}
const wind = (x: number, k: number) => breeze() * (0.09 * sin(time * 0.85 + x * 0.005 + k * 1.7) + 0.05 * sin(time * 1.9 + k * 2.9))
const gust = (x: number, y: number) => {
  const hand = row(HAND)
  return hand.z * bell(length(vec2(x - hand.x, y - hand.y)) / 85)
}

// Boughs that reach in at the window's sides, three on each, 0 to 2 on the left.
// Each droops along a curve of its own; `t` runs from its root to its tip.
const boughAt = (b: number, t: number) => {
  const isLeft = b < 2.5
  const n = isLeft ? b : b - 3
  const reach = isLeft ? 150 + 60 * hash(n, 2) : -95 - 35 * hash(n, 3)
  const y0 = isLeft ? size.y * (0.74 - 0.235 * n + 0.05 * hash(n, 4)) : size.y * (0.93 - 0.15 * n)
  const x = (isLeft ? -14 : size.x + 12) + reach * t
  const y = y0 + 26 * sin(t * 2.2 + n) - 74 * t * t
  return vec2(x + 9 * gust(x, y) * t, y + 60 * wind(x, n) * t * t)
}
const boughNear = (b: number) => 0.16 + 0.22 * hash(b < 2.5 ? b : b + 2, 6)

// The picture beneath has no boughs, so they come in softly.
const arrive = () => max(still, smoothstep(0.2, 2.2, row(STALK).z))

const twigs = shapes(
  { count: 20, instances: 6, cover: 0.05, draw: 'strip' },
  (v, i) => {
    const t = floor(v / 2) / 9
    const a = boughAt(i, t)
    const b = boughAt(i, t + 0.02)
    const way = vec2(vec2(b.x - a.x, b.y - a.y) / max(0.01, length(vec2(b.x - a.x, b.y - a.y))))
    const side = mix(-3, 3, mod(v, 2))
    // On the left it ends where the text begins.
    const limit = composer.z > 0 ? composer.x * size.x - 20 : row(PLACE).y
    const seen = (i < 2.5 ? smoothstep(limit + 4, limit - 16, a.x) : 1) * arrive()
    return { at: onScreen(a.x - way.y * side, a.y + way.x * side), a: vec4(side, t, boughNear(i), seen) }
  },
  spot => {
    const a = clamp(0.5 - (abs(spot.a.x) - 1.5 + 0.95 * spot.a.y) / (px * 1.6), 0, 1) * 0.85 * spot.a.w
    return vec4(mix(vec3(0.13, 0.142, 0.125), vec3(0.3, 0.33, 0.24), spot.a.z) * a, a)
  },
)

// Their leaves: `i` of 0 to 45.
const boughs = shapes(
  { count: 4, instances: 46, cover: 0.12, draw: 'strip' },
  (v, i) => {
    const isLeft = i < 24
    const n = isLeft ? i : i - 24
    const bough = floor(n / 8) + (isLeft ? 0 : 3)
    const t = (mod(n, 8) + 0.6 * hash(i, 1)) / 8
    const place = row(PLACE)
    const from = boughAt(bough, t)
    const x = from.x
    const y = from.y
    const flip = mod(n, 2) < 0.5 ? 1 : -1
    const heading = isLeft ? -0.55 : PI + 0.55
    const turn = heading + flip * (0.42 + 0.35 * hash(i, 5)) + (wind(x, i) + 0.7 * gust(x, y)) * (0.6 + t)
    const near = boughNear(bough)
    if (x > (composer.z > 0 ? composer.x * size.x - 20 : place.y) && isLeft) return { hide: true }
    return leafShape(v, x, y, turn, 34 + 26 * hash(i, 7), 4.6 + 3 * hash(i, 8), near, flip * 0.5, 0.9 * arrive(), 0)
  },
  spot => leafPaint(spot.a, spot.b),
)

const JOINTS = [36, 79, 118, 160, 196]
// The bamboo's paint at a point across it and up it, premultiplied.
const cane = (across: number, h: number, thick: number, top: number, s: number) => {
  let r = thick * (1 - 0.0011 * h) + 0.35 * sin(h * 0.13)
  let ring = 0
  let lip = 0
  for (const j of JOINTS) {
    const at = h - j - 0.05 * across * across
    r += 1.1 * bell(at / 2.6)
    ring = max(ring, bell((at + 0.4) / 0.95))
    lip = max(lip, bell((at - 2.4) / 1.4))
  }
  const d = max(abs(across) - r, max(h - top + 0.3 * across, -h - 4))
  const cover = inside(d, s)
  const round = across / r
  const wet = 0.5 + 0.5 * sin(h * 0.09 + 2 * sin(h * 0.037) + across * 0.2)
  let c = vec3(mix(vec3(0.56, 0.63, 0.43), vec3(0.33, 0.42, 0.31), smoothstep(-0.7, 0.9, round + 0.25 * (wet - 0.5))))
  c = vec3(c * (0.93 + 0.1 * wet) + 0.1 * lip)
  // An ink line that thins and thickens, as a brush does.
  const line = 1.15 + 0.55 * sin(h * 0.071 + (across > 0 ? 2 : 0))
  const ink = max(inside(abs(d + 0.6) - line * 0.62, s), 0.85 * ring)
  c = vec3(mix(c, vec3(0.095, 0.115, 0.09), 0.85 * ink))
  return vec4(c * cover, cover)
}

const bamboo = shapes(
  { count: 44, instances: 2, cover: 0.05, draw: 'strip' },
  (v, i) => {
    const place = row(PLACE)
    const s = place.z
    const grown = smoothstep(0, 1, row(PROPS).y)
    if (grown < 0.02) return { hide: true }
    const top = (i === 0 ? 112 : TALL) * grown
    const h = mix(-5, top + 3, floor(v / 2) / 21)
    const side = mix(-9, 9, mod(v, 2))
    const x = i === 0 ? slim(h) : lean(h)
    return { at: onScreen(place.w + (x + side) * s, place.x + h * s), a: vec4(side, h, i === 0 ? 3 : 5, top) }
  },
  spot => cane(spot.a.x, spot.a.y, spot.a.z, spot.a.w, row(PLACE).z),
)

// Leaves on the two canes, then the grass behind him.
const greens = shapes(
  { count: 4, instances: 32, cover: 0.08, draw: 'strip' },
  (v, i) => {
    const place = row(PLACE)
    const s = place.z
    const stalk = row(STALK)
    if (i < 13) {
      const isMain = i < 9
      const h = isMain ? (i < 4 ? TALL - 3 - i : i < 6 ? 162 : i < 8 ? 120 : 197) : i < 11 ? 110 : 82
      const x = isMain ? lean(h) : slim(h)
      const open = smoothstep(h, h + 14, TALL * 1.08 * smoothstep(0, 1, row(PROPS).y))
      const flip = mod(i, 2) < 0.5 || i === 9 ? 1 : -1
      const droop = i < 4 ? 1.25 - 0.5 * i : 0.34 - 0.5 * hash(i, 12)
      const px0 = place.w + (x + flip * (isMain ? 3.5 : 2)) * s
      const py0 = place.x + h * s
      const sway = wind(px0, i) * 1.3 + gust(px0, py0) - stalk.y * 0.0009
      const turn = (flip > 0 ? droop : PI - droop) + sway
      return leafShape(v, px0, py0, turn, (1 + (29 + 14 * hash(i, 13)) * open) * s, (5.4 + 1.6 * hash(i, 14)) * s * open, 0.82 + 0.18 * hash(i, 15), -flip * 0.42, 1, 0)
    }
    const n = i - 13
    const x = place.w + (-72 + 9.6 * n + 6 * hash(n, 21)) * s
    const y = place.x + (5 * bell((x - place.w - 26 * s) / (70 * s)) - 6) * s
    const body = row(BODY)
    const away = x - body.x
    const part = body.y < 20 * s ? -sign(away) * 0.55 * bell(away / (36 * s)) : 0
    const turn = PI / 2 + (hash(n, 22) - 0.5) * 0.9 + 1.4 * wind(x, n) + 1.5 * -gust(x, y + 8) + part
    return leafShape(v, x, y, turn, (1 + (10 + 17 * hash(n, 23)) * row(PROPS).y) * s, (1.3 + 0.8 * hash(n, 26)) * s, 0.36 + 0.26 * hash(n, 24), 1.5 * (hash(n, 25) - 0.5), 1, 1)
  },
  spot => leafPaint(spot.a, spot.b),
)

const oval = (v: Vec2, rx: number, ry: number) => (length(vec2(v.x / rx, v.y / ry)) - 1) * min(rx, ry)
const turned = (v: Vec2, a: number) => vec2(v.x * cos(a) + v.y * sin(a), v.y * cos(a) - v.x * sin(a))
// Two shapes that melt together, as dough does.
const melt = (a: number, b: number, k: number) => {
  const h = max(k - abs(a - b), 0) / k
  return min(a, b) - h * h * k * 0.25
}

// Where a point beside him is, measured from his feet.
const byHim = (at: Vec2) => {
  const s = row(PLACE).z
  return onScreen(row(BODY).x + at.x * s, row(PLACE).x + row(BODY).y + at.y * s)
}

// Each side of him has a pass of its own: three small programs start far sooner
// than one large one.
const pandaAt = (v: number, view: number) => {
  if (row(VIEW).x !== view) return { hide: true as const }
  const place = row(PLACE)
  const body = row(BODY)
  const s = place.z
  const at = corner(v, -72, 72, -26, 118)
  return { at: byHim(at), a: vec4(at, body.x + at.x * s, place.x + body.y + at.y * s) }
}
const pandaPaint = (a: number, shown: number) => {
  const lies = shown === LYING
  const isBack = shown === BACK
  const at = vec4(a)
  const body = row(BODY)
  const pose = row(POSE)
  const mind = row(MIND)
  const eyes = row(EYES)
  const place = row(PLACE)
  const jelly = row(JELLY)
  const heart = row(HEART)
  const view = row(VIEW)
  const soft = row(SOFT)
  const s = place.z
  const grip = pose.x
  const hang = pose.y
  const steps = mind.z
  const cuddle = soft.x
  const cross = soft.y
  const lift = soft.z
  const sleepy = soft.w
  const lag = jelly.z
  const isAfoot = mind.x === WALKS || mind.x === FIVES
  const walk = isAfoot ? clamp(abs(body.z) / (36 * s), 0, 1) : 0
  // Skipping along, he's up on his legs.
  const run = shown === FRONT && isAfoot ? smoothstep(50, 80, abs(body.z) / s) : 0
  const bored = isBusyWith(PACES) && mind.x === WALKS ? smoothstep(0, 0.6, busyFor()) * smoothstep(0, 0.6, row(LIFE).z - time) : 0
  const five = mind.x === FIVES ? smoothstep(2 * s, 16 * s, body.y) : 0
  // Walking or just standing about, he's up on his legs as well, but not as far.
  const stands = shown === FRONT ? max(run, 0.7 * max(walk * smoothstep(5, 20, abs(body.z) / s), max(bored, five))) : 0
  const way = sign(body.z + 0.01)
  const pain = row(PAIN)
  const ouch = shown === FRONT ? smoothstep(0, 1, pain.x) : 0
  const shock = shown === FRONT ? smoothstep(0, 0.35, pain.z) * (1 - ouch) : 0
  // Asleep, he takes one deep breath now and then.
  const nap = mod(mind.y - 8, BREATH) / 3.4
  const sigh = lies && nap < 1 ? sin(PI * nap) * sin(PI * nap) : 0
  const perched = grip * smoothstep((PERCH - 7) * s, (PERCH - 1) * s, body.y)

  let c = vec4(0)
  let veil = 1
  let edge = 99
  const over = (rgb: Vec3, k: number) => {
    c = laid(c, rgb, k * veil)
  }
  const put = (rgb: Vec3, d: number) => over(rgb, inside(d, s))

  // His shadow stays on the ground.
  const up = body.y / s
  over(vec3(0.045, 0.05, 0.045), (0.55 * bell(length(vec2(at.x / (lies ? 46 : 31), (at.y + up) / 4.6)))) / (1 + up * 0.06))

  // Squash and stretch about his feet, or about the hand that holds him.
  const swell = lies ? 0.03 * sigh : 0.014 * breeze() * sin(time * 2)
  const fly = clamp(abs(body.w) / s * 0.00022, 0, 0.13) * (mind.x === FALLS || mind.x === HELD || isAfoot ? 1 : 0)
  const half = halfway()
  const low = half * view.w
  const turnAway = half * (1 - view.w)
  const tallness = (1 + jelly.x + swell + fly - 0.05 * cuddle) * (lies ? 1 + 0.25 * low : 1 - 0.32 * low)
  const width = (1 - 0.75 * jelly.x - 0.5 * swell - 0.6 * fly + 0.045 * cuddle) * (lies ? 1 - 0.12 * low : 1 + 0.2 * low) * (1 - 0.3 * turnAway)
  const pivot = mix(0, 72, hang)
  const roll = pose.z + 0.085 * walk * (1 - run) * sin(steps) - 0.13 * run * way + 0.05 * ouch * sin(time * 5)
  const spun = turned(vec2(at.x, at.y - pivot), -roll)
  const q0 = vec2(spun.x / width, (spun.y + pivot) / tallness - 2.6 * walk * (1 - run) * abs(sin(steps)) - 10 * stands - 4 * run * abs(sin(steps)))
  // A hand's small wobble in every line.
  const q = vec2(q0.x + 0.45 * sin(q0.y * 0.36 + 1.3 * sin(q0.x * 0.11)), q0.y + 0.45 * sin(q0.x * 0.31 + 1.1 * sin(q0.y * 0.13)))

  const milk = (v: Vec2, h: number) =>
    vec3(mix(vec3(0.985, 0.97, 0.935), vec3(0.8, 0.785, 0.775), smoothstep(0.35, 1.25, length(vec2(v.x * 0.8 + 0.12 * h, v.y - 0.32 * h)) / h)))
  const coal = vec3(vec3(0.265, 0.255, 0.275) * (0.86 + 0.3 * smoothstep(0, 80, q.y + 0.3 * q.x)))
  const press = 0.72 + 0.4 * sin(q.x * 0.19 + q.y * 0.15)
  const line = (d: number, w: number) => over(INK, 0.92 * inside(abs(d) - w * press, s))
  const part = (rgb: Vec3, d: number) => {
    edge = min(edge, d)
    put(rgb, d)
    line(d, 0.95)
  }
  // Tufts along a round edge.
  const fluff = (v: Vec2, much: number) => {
    const a = atan(v.y, abs(v.x))
    const at = a * 5.2 + 0.3 * sin(a * 5) + 20.4
    const n = floor(at)
    const f = fract(at)
    // A few soft tufts at each cheek; his crown and chin stay smooth and round.
    const tuft = smoothstep(0, 0.72, f) * smoothstep(1, 0.72, f) * (0.15 + 0.85 * hash(n, 51))
    return -much * tuft * (0.06 + 0.85 * cos(a) * cos(a) * cos(a) * cos(a))
  }
  const pink = vec3(0.96, 0.6, 0.57)
  const blush = (v: Vec2, much: number) =>
    over(pink, much * smoothstep(1.15, 0.55, length(vec2(v.x / 6.4, v.y / 3.7))) * (0.78 + 0.22 * sin((v.x * 1.1 + v.y) * 2.1)) * c.a)
  const hair = (v: Vec2, x: number, y: number) => {
    const k = clamp(floor((v.x - x) / 4.2 + 0.4), -1, 1)
    put(INK, stick(v, x + k * 3.4, y - abs(k), x + k * 5 + 1.5 - 5 * lag, y + 4.6 - abs(k) * 1.4) - 0.85)
  }
  // One eye: `v` is measured from its middle, `out` is 1 on the right and -1 on the left.
  const glide = row(CHUTE).x * (mind.x === GLIDES ? 1 : 0)
  const fiveSide = row(FIVE).y
  const blink = bell((busyFor() - 0.4) / 0.075) + bell((busyFor() - 0.75) / 0.075)
  const eye = (v: Vec2, out: number, shut: number, lid: number) => {
    const m = vec2(v.x * out, v.y)
    const slant = m.y - 3.6 - 0.62 * m.x
    const patch = oval(turned(m, 0.62), 6.5, 8.7)
    put(coal, mix(patch, max(patch, slant), lid))
    const snow = vec3(0.98, 0.97, 0.94)
    if (ouch > 0.4) {
      // Squeezed shut, > and <.
      put(snow, stick(vec2(m.x, abs(m.y + 0.4)), -2.8, 0, 3, 3.1) - 0.95)
    } else if (shock > 0.4) {
      put(snow, length(v) - 5.9)
      put(vec3(0.035, 0.03, 0.045), length(vec2(v.x - 1.3 * eyes.x, v.y - 1.2 * eyes.y)) - 2.5)
    } else if (cuddle > 0.5 || (heart.w > 0 && lift > 0.4)) {
      put(snow, max(abs(length(vec2(v.x, v.y + 2)) - 3.9) - 0.85, -v.y - 1.5))
    } else if (shut > 0.5) {
      put(snow, stick(v, -3, 0.5 * out - 0.6, 3, -0.5 * out - 0.6) - 0.75)
    } else {
      const open = clamp(1.05 - blink - 0.36 * bored, 0.12, 1)
      const r = 4.4 + 0.6 * hang
      const e = vec2(v.x - 1.1 * eyes.x, (v.y - 0.9 * eyes.y) / open)
      put(vec3(0.035, 0.03, 0.045), mix(length(e) - r, max(length(e) - r, slant + 1), lid))
      if (open > 0.5) {
        put(vec3(1), length(vec2(e.x - 1.2, e.y - 1.35)) - 1.75)
        put(vec3(0.75), length(vec2(e.x + 1.5, e.y + 1.6)) - 0.8)
      }
    }
    if (lid > 0.3) put(INK, stick(m, -6.4, -0.6, 5.4, 6.6) - 1.05 * lid)
  }

  // Moonlight along his edge, so his dark parts stand out from the dusk.
  const lit = () => {
    const shine = 0.62 + 0.38 * smoothstep(-40, 60, q.x + q.y - 30)
    const a = max(0.46 * shine * inside(edge - 2, s), 0.17 * exp(-max(edge, 0) / 8) * smoothstep(27, 9, edge))
    return vec4(c + vec4(vec3(0.6, 0.64, 0.56) * a, a) * (1 - c.a))
  }

  if (lies) {
    // Flat out on his tummy.
    const puff = 2 * sigh
    const w = vec2(q.x, q.y)
    part(coal, oval(vec2(w.x - 47, w.y - 20 - puff), 5.2, 5))
    part(milk(vec2(w.x - 27, w.y - 17), 27), oval(vec2(w.x - 26, w.y - 14.5), 25, 17 + puff) + fluff(vec2(w.x - 26, w.y - 14), 1.5))
    part(coal, oval(vec2(w.x - 46, w.y - 6), 10.5, 6.6))
    put(coal, max(oval(vec2(w.x - 11, w.y - 15), 14, 17.5 + 0.7 * puff), -w.y))
    const h = vec2(w.x + 13, w.y - 20 - 0.5 * puff)
    part(coal, length(vec2(abs(h.x - 3 * lag) - 21, h.y - 17)) - 8.4)
    const head = melt(oval(vec2(h.x, h.y - 2), 28, 19.5), oval(vec2(h.x, h.y + 7), 33, 12.5), 9)
    part(milk(h, 30), head + fluff(vec2(h.x, h.y + 5), 1.9))
    hair(w, -13, 41 + 0.5 * puff)
    const isOut = sleepy > 0.5 || mind.y > 5
    blush(vec2(abs(h.x + 1) - 21, h.y + 6), 0.75)
    const out = h.x + 1 - eyes.x > 0 ? 1 : -1
    eye(vec2(h.x + 1 - eyes.x - 12.5 * out, h.y + 0.5), out, isOut ? 1 : 0, 0)
    put(INK, oval(vec2(h.x - 1 - eyes.x, h.y + 3.6), 2.8, 1.9))
    part(coal, oval(vec2(w.x + 40, w.y - 5), 10, 6.2))
    part(coal, oval(vec2(w.x - 9, w.y - 5), 10.5, 6.4))
    const claw = vec2(abs(w.x + (w.x < -16 ? 41.7 : -7.3)) - 2, w.y)
    put(vec3(0.72, 0.7, 0.7), stick(claw, 0, 1.4, 0, 4.4) - 0.55)
    return lit()
  }

  // While he waits he tilts his head, twitches an ear, yawns, or pats his tummy.
  const isFree = (1 - walk) * (1 - grip) * (1 - hang) * (1 - lift) * (1 - cross) * (1 - cuddle) * (isBack || body.y > 1 ? 0 : 1)
  const u = busyFor()
  const act = isFree * smoothstep(0, 0.45, u) * smoothstep(0, 0.6, row(LIFE).z - time) * (1 - ouch) * (1 - shock)
  const book = row(PROPS).x * isFree
  const holds = smoothstep(0.45, 0.8, book)
  const curious = isBusyWith(LOOKS) ? act * (u < 1.7 ? -1 : 1) * smoothstep(3.9, 3.3, u) : isBusyWith(READS) ? 0.5 * holds * smoothstep(PAGE + 2, PAGE + 2.6, u) : 0
  const twitch = isBusyWith(LOOKS) || isBusyWith(RESTS) ? isFree * max(0, sin(u * 21)) * smoothstep(0.1, 0.3, u) * smoothstep(0.9, 0.7, u) : 0
  const yawn = isBusyWith(YAWNS) ? act : 0
  const pats = isBusyWith(PATS) ? act : 0
  const huff = isBack ? 1.3 * max(0, sin(time * 5.2)) : 0

  // Feet, then his round body with a dark band over the shoulders.
  // His left and right don't cross the middle here, so only the nearer is worked out.
  const side = q.x > 0 ? 1 : -1
  const m = vec2(q.x * side, q.y)
  const step = max(0, sin(steps + (side > 0 ? 0 : PI)))
  const fx = mix(13.5, 11, max(grip, hang))
  const fy = mix(5.4, -5 + 2 * side * sin(time * 6) * hang, hang) + 5.5 * walk * step + 6 * grip * (1 - perched) * step + (side > 0 ? huff * 1.6 : 0)
  const kick = m.x - fx
  if (stands > 0.02) {
    // Two stubby legs that go pit-a-pat under his round body.
    const stride = max(run, 0.6 * walk)
    for (const leg of [-1, 1]) {
      const swing = steps + (leg > 0 ? 0 : PI)
      const footX = 10 * leg + way * 8 * stride * cos(swing)
      const footY = 4.8 - 12.5 * stands + 8 * stride * max(0, sin(swing))
      const hip = stick(q, 10 * leg, 9, footX, footY + 1) - 5
      part(coal, melt(hip, oval(vec2(q.x - footX - 1.5 * way * run, q.y - footY), 7.4, 5), 3))
    }
  } else {
    part(coal, melt(oval(vec2(kick, m.y - fy), 10, 6.6 + 1.5 * hang), oval(vec2(m.x - 11, m.y - 13), 9, 9), 6))
  }
  const bodyAt = vec2(q.x, q.y - 21)
  const trunk = melt(oval(bodyAt, 27, 19), oval(vec2(q.x, q.y - 15), 28.5, 13), 8)
  put(milk(bodyAt, 28), trunk + fluff(bodyAt, 1.3))
  put(coal, max(trunk, 26.5 - q.y + 0.0085 * q.x * q.x * (isBack ? 1.4 : 1)))
  if (isBack) {
    put(coal, max(trunk, q.y - 5 - 0.006 * q.x * q.x))
    blush(vec2(abs(q.x) - 11, q.y - 13), 0.55)
    line(abs(length(vec2(abs(q.x) - 9.5, q.y - 17)) - 10) + max(0, q.y - 9.5), 0.75)
    part(coal, length(vec2(q.x, q.y - 12 - huff)) - 4.4)
  }
  line(trunk, 0.95)
  edge = min(edge, trunk)
  // Sitting, his soles face you.
  const sits = isBack ? 0 : row(QUIET).y
  if (sits > 0.1) {
    // They swing up from under him as he sits back.
    const grow = 1.02 - sits
    const v = turned(vec2(q.x * side - 17, q.y - 6.6 + 6 * grow - 1.1 * sin(time * 4 + side) * pats), -0.28)
    part(coal, oval(v, 9, 8) + 6 * grow)
    const k = clamp(floor(v.x / 3.9 + 0.5), -1, 1)
    const toe = length(vec2(v.x - 3.9 * k, v.y - 3.9 + 0.9 * abs(k))) - 1.45
    put(vec3(0.76, 0.56, 0.55), min(oval(vec2(v.x, v.y + 1.6), 4.3, 3.1), toe) + 7 * grow)
  }

  // On the bamboo, it runs between his tummy and his paws.
  if (grip > 0.02) {
    const h = (at.w - place.x) / s
    const stalk = vec4(cane((at.z - place.w) / s - lean(h), h, 5, TALL, s) * smoothstep(0.25, 0.85, grip))
    c = vec4(stalk + c * (1 - stalk.a))
  }

  const hello = row(STALK).z
  const hi = max(smoothstep(0.1, 0.45, hello) * smoothstep(2.6, 2.2, hello), isBusyWith(WAVES) ? act : 0) * (1 - grip) * (1 - hang)
  // A few bites, then he just enjoys the view.
  const bite = mod(u, 18)
  const chew = perched * (0.5 + 0.5 * sin(time * 7.5)) * smoothstep(3.2, 3.6, bite) * smoothstep(6.6, 6.2, bite)
  for (const side of [-1, 1]) {
    const m = vec2(q.x * side, q.y)
    const isEater = side < 0 ? perched : 0
    const swap = sin(steps + (side > 0 ? 0 : PI))
    let hx = mix(26.5, 3, grip)
    let hy = mix(16.5 - 1.5 * cross, 33 + 7 * swap * (1 - perched), grip)
    hx = mix(hx, 31, hang)
    hy = mix(hy, 32 + 3 * sin(time * 7 + side), hang)
    hx = mix(hx, 17.5, cuddle * (1 - grip) * (1 - hang) * (isBack ? 0 : 1))
    hy = mix(hy, 34, cuddle * (1 - grip) * (1 - hang) * (isBack ? 0 : 1))
    hx = mix(hx, side < 0 ? 9 : 17, side < 0 ? max(pats, yawn) : pats * 0.4)
    hy = mix(hy, side < 0 ? mix(20 + 3.5 * sin(time * 9), 37, yawn) : 18, side < 0 ? max(pats, yawn) : pats * 0.4)
    // Fists pump as he skips, and paws fly up when he's startled.
    const pump = sin(steps + (side > 0 ? PI : 0))
    hx = mix(hx, 27 + 3 * side * way * pump, run)
    hy = mix(hy, 24 + 8 * pump, run)
    // Behind his back for the book, then on both its edges.
    const reach = side > 0 ? smoothstep(0, 0.12, book) * (1 - holds) : 0
    hx = mix(mix(hx, 27, reach), 17, holds)
    hy = mix(mix(hy, 13, reach), 17, holds)
    hx = mix(hx, 36, shock)
    hy = mix(hy, 50 + 2 * sin(time * 16 + side), shock)
    hx = mix(hx, 19, ouch * (1 - hang))
    hy = mix(hy, 12, ouch * (1 - hang))
    const isRaised = max(lift * (1 - hang) * (side > 0 ? 1 - grip : 1), side < 0 ? hi : 0)
    hx = mix(hx, 43 + 2 * sin(time * 11 + side), isRaised)
    hy = mix(hy, 55 + 4 * sin(time * 11 + side + 1), isRaised)
    hx = mix(hx, 14, isEater * (1 - lift))
    hy = mix(hy, 36 + 1.4 * chew, isEater * (1 - lift))
    // These two are drawn later, in front of his head.
    if (glide > 0.5 || (side === fiveSide && five > 0.3)) continue
    if (bored > 0.02) {
      // Paws behind his back: only his elbows stick out.
      const ex = mix(24, 34.5, bored)
      const ey = mix(24, 21, bored)
      const bent = melt(stick(m, 20.5, 32, ex, ey) - 6, stick(m, ex, ey, mix(26.5, 12, bored), mix(16.5, 12, bored)) - 5.8, 2)
      part(coal, max(bent, -trunk - 30 * (1 - bored) - 1))
      continue
    }
    const arm = stick(m, 20.5, 31, hx + 2 * lag * side * (1 - grip), hy)
    part(coal, arm - 6.4)
  }

  // The head: narrow at the top and all cheeks below.
  const nod = 0.9 * eyes.y - 1.2 * chew + (isBack ? huff * 0.5 : 0)
  const h = turned(vec2(q.x - 1.6 * eyes.x - 3 * lag - 3 * curious - 4 * run * way, q.y - 53 - nod - 1.6 * yawn - 2.5 * shock + 2 * ouch), 0.2 * curious - 0.05 * eyes.x + 0.1 * ouch)
  const earSide = h.x - 4.5 * lag > 0 ? 1 : -1
  const flick = earSide > 0 ? twitch : 0
  const ear = vec2(h.x - earSide * (22 + 1.8 * flick) - 4.5 * lag, h.y - 18.5 + 2 * lag * earSide + 2.6 * flick - 2.5 * shock + 4 * ouch)
  part(coal, melt(length(ear) - 8.2, length(vec2(ear.x + earSide * 3, ear.y + 4)) - 7, 4))
  const cheeks = 1.5 * cuddle + 1.6 * cross + 1.2 * chew
  const head = melt(oval(vec2(h.x, h.y - 3), 28, 21), oval(vec2(h.x, h.y + 7), 33.5 + cheeks, 14.5), 10)
  part(milk(h, 32), head + fluff(vec2(h.x, h.y + 4), 2.1))
  hair(h, 0, 22.6)
  if (ouch > 0.05) {
    // A bump on his head.
    part(vec3(0.95, 0.62, 0.58), oval(vec2(h.x - 10, h.y - 22), 6.2 * ouch, 5.2 * ouch))
  }

  if (isBack) {
    // The little cross mark of someone who isn't talking to you.
    const m = vec2((h.x - 11) / (1 + 0.08 * huff), (h.y - 6) / (1 + 0.08 * huff))
    const a = vec2(abs(m.x), abs(m.y))
    put(vec3(0.78, 0.27, 0.25), min(stick(a, 1.7, 5.2, 1.9, 2), stick(a, 1.9, 2, 5.2, 1.7)) - 0.95)
    return lit()
  }

  // The face slides toward whatever he's looking at.
  const f = vec2(h.x - 4.4 * eyes.x, h.y - 2.6 * eyes.y)
  blush(vec2(abs(f.x) - 21.5, f.y + 9), 0.55 + 0.35 * cuddle)
  const out = f.x > 0 ? 1 : -1
  eye(vec2(f.x - 13.2 * out, f.y), out, yawn, cross)
  put(INK, melt(oval(vec2(f.x, f.y + 4.6), 2.9, 1.7), oval(vec2(f.x, f.y + 5.6), 1.6, 1.5), 1.5))
  if (ouch > 0.4) {
    // A wobbly mouth and one tear.
    put(INK, max(abs(f.y + 10.4 - 0.9 * sin(f.x * 1.5 + time * 6)) - 0.65, abs(f.x) - 4.4))
    const fall = fract(time * 0.9)
    const tear = vec2(f.x + 19, f.y + 5 + 11 * fall)
    put(vec3(0.62, 0.8, 0.93), melt(length(tear) - 2, stick(tear, 0, 0, 0, 3) - 0.5, 1.5) + 3 * smoothstep(0.75, 1, fall))
  } else if (shock > 0.4) {
    part(vec3(0.62, 0.27, 0.28), oval(vec2(f.x, f.y + 11.5), 2.6, 3.4))
  } else if (run > 0.5 || glide > 0.5 || five > 0.3) {
    put(vec3(0.72, 0.3, 0.3), max(oval(vec2(f.x, f.y + 8.6), 3.2, 3.8), f.y + 8.4))
  } else if (hang > 0.5) {
    put(INK, oval(vec2(f.x, f.y + 11), 1.9, 2.5))
  } else if (bored > 0.5) {
    put(INK, stick(f, -2.4, -9.4, 2.4, -9.8) - 0.65)
  } else if (yawn > 0.15) {
    part(vec3(0.62, 0.27, 0.28), oval(vec2(f.x, f.y + 11.5), 2 + 1.8 * yawn, 0.6 + 4.4 * yawn))
  } else if (cross > 0.5) {
    put(INK, stick(vec2(abs(f.x), f.y), 0, -8.8, 2.8, -11) - 0.7)
  } else if (heart.w > 0 && lift > 0.4) {
    put(vec3(0.72, 0.3, 0.3), max(oval(vec2(f.x, f.y + 8.6), 3.4, 4.2), f.y + 8.4))
  } else if (chew > 0.05) {
    put(INK, stick(f, -1.6 + chew, -9.8, 1.6 + chew, -9.8 - 0.6 * chew) - 0.7)
  } else {
    put(INK, max(abs(length(vec2(abs(f.x) - 2.1, f.y + 8.4)) - 2.1) - 0.6, f.y + 8.6))
  }

  // Arms that go up beside his head are in front of it.
  if (glide > 0.5) part(coal, melt(stick(m, 24, 31, 38, 50) - 5.8, stick(m, 38, 50, 33, 74) - 5.6, 3))
  else if (five > 0.3 && side === fiveSide) {
    const toX = mix(35, clamp((side * (row(HAND).x - body.x)) / s, 27, 48), five)
    const toY = mix(40, clamp((row(HAND).y - place.x - body.y) / s, 32, REACH), five)
    const paw = vec2(m.x - toX, m.y - toY)
    part(coal, melt(stick(m, 25, 33, toX, toY) - 6.2, length(paw) - 8.2, 3))
    put(vec3(0.76, 0.56, 0.55), min(oval(vec2(paw.x, paw.y + 1.6), 3.9, 3), length(vec2(abs(paw.x) - 2.6, paw.y - 3.4)) - 1.5) + 6 * (1 - five))
  }

  // A shoot to nibble, once he's settled up there.
  const snack = perched * (1 - lift)
  if (snack > 0.02) {
    veil = smoothstep(0.1, 0.9, snack)
    const v = turned(vec2(q.x + 13.5, q.y - 38.5 - 1.4 * chew), 0.5)
    put(vec3(0.38, 0.47, 0.32), max(abs(v.y - 2.4 - 0.15 * v.x) - 2.2 * sin(PI * clamp((v.x + 21) / 13, 0, 1)), max(-v.x - 21, v.x + 8)))
    const shoot = stick(v, -11, 0, 9, 0) - 2
    part(vec3(0.62, 0.7, 0.45), shoot)
    part(coal, length(vec2(q.x + 14, q.y - 36 - 1.4 * chew)) - 5.4)
    veil = 1
  }
  return lit()
}

// His parachute: six bright gores, drawn behind him, with its cords in his paws.
const chute = shapes(
  { count: 4, cover: 0.05, draw: 'strip' },
  v => {
    const open = row(CHUTE).x
    if (open < 0.02) return { hide: true }
    const at = corner(v, -104, 104, 52, 196)
    return { at: byHim(at), a: vec4(at, open, row(PLACE).z) }
  },
  spot => {
    const s = spot.a.w
    const open = smoothstep(0, 1, spot.a.z)
    const v = turned(vec2(spot.a.x, spot.a.y - 72), -row(POSE).z)
    const wide = 66 * open
    const tall = 46 * (0.35 + 0.65 * open)
    const foot = mix(26, 58, open)
    const k = vec2(v.x / wide, (v.y - foot) / tall)
    const top = length(vec2(k.x, max(k.y, 0)))
    // How far round the dome each gore is, from -1 to 1.
    const across = clamp(k.x / sqrt(max(0.02, 1 - 0.92 * k.y * k.y)), -1, 1)
    const n = (across + 1) * 3
    const hem = 7 * (1 - 4 * (fract(n) - 0.5) * (fract(n) - 0.5))
    const dome = max((top - 1) * 0.86 * tall, foot + 0.6 * hem - v.y - 2)
    let c = vec4(0)
    const put = (rgb: Vec3, d: number, k: number) => {
      c = laid(c, rgb, inside(d, s) * k)
    }
    const x = abs(v.x)
    const cords = min(stick(vec2(x, v.y), 28, 4, wide * 0.97, foot), min(stick(vec2(x, v.y), 28, 4, wide * 0.64, foot + 1), stick(vec2(x, v.y), 28, 4, wide * 0.32, foot + 1)))
    put(vec3(0.78, 0.76, 0.7), cords - 0.5, 0.8 * open)
    const i = min(5, floor(n))
    const hue = i < 1 ? vec3(0.9, 0.4, 0.38) : i < 2 ? vec3(0.96, 0.64, 0.33) : i < 3 ? vec3(0.97, 0.84, 0.45) : i < 4 ? vec3(0.49, 0.76, 0.5) : i < 5 ? vec3(0.41, 0.65, 0.88) : vec3(0.68, 0.53, 0.83)
    const light = 0.8 + 0.2 * sin(PI * fract(n)) + 0.12 * (k.y - 0.4)
    put(INK, dome - 1.1, 1)
    put(vec3(hue * light), dome, 1)
    const seam = min(fract(n), 1 - fract(n)) * wide * 0.33 * sqrt(max(0, 1 - 0.92 * k.y * k.y))
    put(INK, max(seam - 0.45, dome), 0.55)
    return c
  },
)

const pandaBox = { count: 4, cover: 0.026, draw: 'strip' } as const
const front = shapes(pandaBox, v => pandaAt(v, FRONT), spot => pandaPaint(spot.a, FRONT))
const lying = shapes(pandaBox, v => pandaAt(v, LYING), spot => pandaPaint(spot.a, LYING))
const back = shapes(pandaBox, v => pandaAt(v, BACK), spot => pandaPaint(spot.a, BACK))

// His book. It comes from behind his back, opens in front of him, and goes back there.
const bookPass = shapes(
  { count: 4, cover: 0.012, draw: 'strip' },
  v => {
    const out = row(PROPS).x
    if (out < 0.03 || row(VIEW).x !== FRONT || row(MIND).x !== WALKS) return { hide: true }
    const at = corner(v, -30, 58, -8, 48)
    return { at: byHim(at), a: vec4(at, out, row(PLACE).z) }
  },
  spot => {
    const at = vec2(spot.a.xy)
    const s = spot.a.w
    const out = smoothstep(0.02, 0.5, spot.a.z)
    const front = smoothstep(0.42, 0.72, spot.a.z)
    const wide = smoothstep(0.66, 1, spot.a.z)
    let c = vec4(0)
    const put = (rgb: Vec3, d: number) => {
      c = laid(c, rgb, inside(d, s))
    }
    const mx = mix(mix(15, 38, out), 0, front)
    const my = mix(mix(18, 22, out), 19, front) + 3 * sin(PI * front)
    const v = turned(vec2(at.x - mx, at.y - my), 0.35 * (1 - front) * out)
    const half = mix(9, 17.5, wide)
    const x = abs(v.x)
    // The covers lean back from the spine, so their outer edges stand a little higher.
    const y = v.y - 0.12 * x * wide
    const box = (w: number, h: number, round: number) => {
      const d = vec2(max(x - w + round, 0), max(abs(y) - h + round, 0))
      return length(d) - round
    }
    // A page he turns stands above the covers as it goes over.
    const line = mod(busyFor() - 2 - PAGE + 1.1, PAGE)
    const flip = busyFor() > PAGE && line < 1.1 && wide > 0.99 ? line / 1.1 : -1
    if (flip > 0) {
      const tipX = 15.5 * cos(PI * flip)
      const tall = 14 + 12 * sin(PI * flip)
      const along = clamp(v.x / (abs(tipX) > 0.5 ? tipX : 0.5), 0, 1.02)
      const top = mix(12, tall, along)
      put(INK, max(max(-v.x * sign(tipX) - 1, abs(v.x) - abs(tipX) - 1), max(v.y - top - 1, 8 - v.y)))
      put(vec3(vec3(0.86, 0.79, 0.64) * (1 - 0.18 * along)), max(max(-v.x * sign(tipX), abs(v.x) - abs(tipX)), max(v.y - top, 8 - v.y)))
    }
    put(INK, box(half - 0.4, 14.4, 2) - 0.2)
    put(vec3(0.93, 0.89, 0.8), box(half - 1.4, 13.4, 1.4))
    const cover = vec2(v.x, y + 1.6)
    const board = length(vec2(max(x - half + 2, 0), max(abs(cover.y) - 10.8, 0))) - 2
    put(INK, board - 0.9)
    const worn = 0.9 + 0.12 * sin(v.x * 0.5 + v.y * 0.35) + 0.1 * smoothstep(-12, 12, v.y)
    put(vec3(vec3(0.56, 0.29, 0.27) * worn), board)
    // The spine, and a bamboo leaf on each cover.
    put(vec3(0.42, 0.2, 0.2), max(x - 1.7, abs(cover.y) - 12.6))
    const leaf = turned(vec2(x - half * 0.55, cover.y), 0.9)
    put(vec3(0.85, 0.76, 0.55), max(abs(leaf.y) - 2.3 * sin(PI * clamp((leaf.x + 5.5) / 11, 0, 1)), abs(leaf.x) - 5.5) + (wide > 0.5 ? 0 : 9))
    // While it's behind him, he hides it.
    const him = min(length(vec2(at.x / 28.5, (at.y - 18) / 19)), length(vec2(at.x / 32, (at.y - 50) / 22)))
    c = vec4(c * mix(smoothstep(0.98, 1.02, him), 1, smoothstep(0.02, 0.12, front)))
    // His paws hold it.
    const paw = length(vec2(abs(at.x) - 17.5, at.y - 14)) + (front > 0.9 ? 0 : 99)
    put(INK, paw - 6)
    put(vec3(0.25, 0.24, 0.26), paw - 5.1)
    return c
  },
)

// Grass in front of his feet, and the leaves that fall.
const nearGrass = shapes(
  { count: 4, instances: 12, cover: 0.03, draw: 'strip' },
  (v, i) => {
    const place = row(PLACE)
    const s = place.z
    if (i > 8) {
      const leaf = row(LEAF + i - 9)
      if (leaf.w < 0) return { hide: true }
      const isDown = leaf.z > 0
      const turn = isDown ? 0.15 + i : leaf.z < 0 ? 0.35 : 0.9 * sin(leaf.w * 2.1 + i * 2 + 1.2) - 0.3
      const seen = min(1, leaf.w * 3) * smoothstep(6, 4.6, leaf.z)
      return leafShape(v, leaf.x - 9 * s, place.x + leaf.y - (isDown ? 2 * s : 0), isDown ? 0.12 : turn, 20 * s, 4.2 * s, 0.95, 0.5, seen, 0)
    }
    const x = place.w + (-56 + 15 * i + 9 * hash(i, 31)) * s
    const y = place.x - (7 + 3 * hash(i, 32)) * s
    const away = x - row(BODY).x
    const turn = PI / 2 + (hash(i, 33) - 0.5) * 1.1 + 1.5 * wind(x, i + 40) - 1.5 * gust(x, y + 8) - sign(away) * 0.4 * bell(away / (30 * s))
    // It parts where he sits, so his feet show.
    const room = row(BODY).y < 30 * s ? smoothstep(24, 42, abs(away) / s) : 1
    return leafShape(v, x, y, turn, (2 + (7 + 10 * hash(i, 34)) * room) * s, 1.6 * s, 0.42 + 0.2 * hash(i, 35), 1.5 * (hash(i, 36) - 0.5), room, 1)
  },
  spot => leafPaint(spot.a, spot.b),
)

// Hearts when he's fond of you, small z's when he's asleep, a puff when he's cross.
const bits = shapes(
  { count: 4, instances: 11, cover: 0.03, draw: 'strip' },
  (v, i) => {
    const body = row(BODY)
    const place = row(PLACE)
    const heart = row(HEART)
    const soft = row(SOFT)
    const s = place.z
    const isLow = row(VIEW).x === 1
    let t = 0
    let kind = 0
    let x = 0
    let y = 0
    if (i < 3) {
      t = (heart.z - 0.28 * i) / 1.7
      x = -22 + 21 * i + 5 * sin(t * 5 + i * 2)
      y = (isLow ? 46 : 84) + 30 * t + 5 * hash(i, 41)
    } else if (i < 5) {
      kind = 1
      // Two for each breath, and then he's still.
      t = soft.w > 0.5 && isLow ? (mod(row(MIND).y - 8, BREATH) - 0.9 * (i - 3)) / 3 : -1
      x = -42 - 15 * t + 3 * sin(t * 6)
      y = 38 + 32 * t
    } else if (i > 6) {
      const pain = row(PAIN)
      if (i > 9) {
        // He's startled!
        kind = 4
        t = pain.z > 0.15 && pain.x < 0.3 ? min(0.5, 1.15 - pain.z) : -1
        x = 34
        y = 92 + 16 * min(0.3, t)
      } else {
        // Stars go round his sore head, behind it and in front.
        kind = 3
        const since = (time - row(FIVE).z) / 0.7
        const turn = time * 4.4 + (i - 7) * 2.094
        t = pain.x > 0.5 ? 0.5 : -1
        x = 31 * cos(turn)
        y = 80 + 6 * sin(turn)
        if (since < 1 && pain.x < 0.5) {
          // Clap! They fly off where his paw met the hand.
          const a = PI * (0.5 + 0.6 * (i - 8))
          t = 0.2 + 0.8 * since
          x = (row(HAND).x - body.x) / s + (12 + 24 * since) * cos(a)
          y = (row(HAND).y - place.x - body.y) / s + (10 + 24 * since) * sin(a)
        }
      }
    } else {
      kind = 2
      t = soft.y > 0.5 && !isLow ? fract(time * 0.7 + 0.5 * (i - 5)) : -1
      x = (i < 5.5 ? -1 : 1) * (31 + 9 * t)
      y = 73 + 15 * t
    }
    if (t <= 0 || t >= 1) return { hide: true }
    const at = corner(v, -1.5, 1.5, -1.5, 1.5)
    const r = (kind < 0.5 ? 6 + hash(i, 42) : kind < 1.5 ? 4 + 2 * t : kind < 2.5 ? 3 + 2 * t : kind < 3.5 ? 5 : 8) * smoothstep(0, 0.2, t) * s
    return {
      at: onScreen(body.x + x * s + at.x * r, place.x + body.y + y * s + at.y * r),
      a: vec4(at, kind, r),
      b: vec4(smoothstep(1, 0.6, t), 0, 0, 0),
    }
  },
  spot => {
    const v = vec2(spot.a.xy)
    const r = spot.a.w
    if (spot.a.z < 0.5) {
      const d = length(vec2(v.x * 1.05, v.y * 1.12 + 0.12 - 0.62 * sqrt(abs(v.x) + 0.02))) - 0.86
      const a = inside(d, r) * spot.b.x
      return vec4(mix(vec3(0.93, 0.5, 0.49), vec3(0.98, 0.72, 0.68), smoothstep(0.5, -0.4, length(vec2(v.x + 0.35, v.y - 0.35)))) * a, a)
    }
    if (spot.a.z > 2.5) {
      const isStar = spot.a.z < 3.5
      // A round-pointed star, or an exclamation mark.
      const five = 0.62 + 0.24 * cos(5 * (atan(v.y, v.x) - PI / 2))
      const mark = min(stick(v, 0.12, 0.95, 0, -0.1) - 0.2, length(vec2(v.x + 0.05, v.y + 0.72)) - 0.23)
      const e = isStar ? length(v) - five : mark
      const line = inside(e - 0.16, r) * spot.b.x
      const fill = inside(e, r) * spot.b.x
      return vec4(vec3(0.98, 0.84, 0.46) * fill + vec3(0.09, 0.08, 0.07) * (line - fill), line)
    }
    let d = min(stick(v, -0.7, 0.8, 0.7, 0.8), min(stick(v, 0.7, 0.8, -0.7, -0.8), stick(v, -0.7, -0.8, 0.7, -0.8))) - 0.17
    if (spot.a.z > 1.5) d = abs(melt(length(vec2(v.x + 0.25, v.y)) - 0.6, length(vec2(v.x - 0.45, v.y - 0.1)) - 0.45, 0.3)) - 0.15
    const a = 0.85 * inside(d, r) * spot.b.x
    return vec4(vec3(0.82, 0.8, 0.76) * a, a)
  },
)

const firefly = shapes(
  { count: 4, cover: 0.02, draw: 'strip' },
  v => {
    const fly = row(FLY)
    const s = row(PLACE).z
    if (row(QUIET).z < 0.01) return { hide: true }
    const at = corner(v, -22, 22, -22, 22)
    return { at: onScreen(fly.x + at.x * s, fly.y + at.y * s), a: vec4(at, fly.z, s) }
  },
  spot => {
    const v = vec2(spot.a.xy)
    const d = length(v)
    const beat = 0.55 + 0.45 * sin(time * 1.9) * sin(time * 0.63 + 1)
    const wings = 0.35 * bell(length(vec2((abs(v.x) - 2.3) / 1.5, (v.y - 1.6) / (0.8 + abs(sin(time * 37))))))
    const core = inside(d - 1.5, spot.a.w)
    const glow = (0.34 * exp(-d / 3.4) + 0.12 * bell(d / 9)) * beat * smoothstep(22, 15, d)
    // More light than cover, so it shines on what's behind.
    return vec4(vec4(vec3(0.98, 0.9, 0.52) * (glow + core * (0.55 + 0.45 * beat)) + vec3(0.7, 0.72, 0.66) * wings, core * 0.9 + 0.4 * wings) * row(QUIET).z)
  },
)

export default shader({ fps: 30, passes: [touch, panda, world, open, dusk, twigs, boughs, bamboo, greens, chute, front, bookPass, lying, back, nearGrass, bits, firefly] })
