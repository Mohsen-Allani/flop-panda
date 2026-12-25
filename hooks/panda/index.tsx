import type { EngineInterface, RenderInput } from 'claude-code'

import type { Mood } from '../register'
import { NIGHT } from './night'
import { STILL_SCENE } from './still'

// The name of his scene, the color behind the chat, the colors of the side windows, and
// the still picture beneath the live scene.
export const PANDA = {
  scene: 'bamboo',
  tint: '#181a19',
  colors: NIGHT,
  still: STILL_SCENE,
}

export function drawPanda($: EngineInterface, e: RenderInput<'Backdrop', 'desktop' | 'mobile'>, mood: Mood, still: string) {
  const { Shader, Svg } = $.ui.resolve(e)

  return (
    <Shader module="./scene.ts" values={mood}>
      <Svg source={still} alt="Flop, a small panda, beside a bamboo stalk" isInteractive />
    </Shader>
  )
}
