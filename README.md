# Flop the Panda

Claude is thinking. Throw a panda.

![The demo: Flop is thrown across the window, reads, waves, gets angry, jumps, eats bamboo, gets petted, gives a high five, sulks, comes down under a parachute and falls asleep](docs/flop.webp)

Flop is a small panda who lives in the bottom right corner of the Claude desktop app, next to his bamboo. He keeps you company while Claude works, and he lets you know when it's your turn. He's free, and he goes away when you ask him to.

## What he does while Claude works

- Claude is busy: he sits down with a book, eats some bamboo or climbs it.
- Claude has a question for you: he waves until you answer.
- Claude is done: he jumps, and hearts come out.
- Something went wrong: he's angry about it too.
- Nobody has touched anything for a while: he lies down and falls asleep.

## What you can do to him

- **Throw him.** Hold him with the mouse, swing and let go. He bounces off the walls. A bad landing leaves a bump and some stars.
- **Throw him high.** He often has a parachute with him.
- **Let go of him next to the bamboo.** He grabs it, holds on for a moment and slides down.
- **Hold the mouse still beside him.** After about three seconds he usually runs over and gives you a high five.
- **Pet him.** He closes his eyes and hearts come out. He watches your mouse the rest of the time.
- **Shake his bamboo.** Click it and the leaves fall. Wave the mouse at one and you may blow it onto his head.
- **Poke him.** Twice makes him angry, and the third time he turns his back on you. Pet him and he forgives you.

![Flop reading, being petted, giving a high five, jumping for joy, angry, sulking with his back turned, wearing a leaf, and under his parachute](docs/moods.png)

## Bring him home

You need the Claude desktop app with Claude Code 2.1.286 or newer. He shows up in the Code tab.

1. Click **+** next to the message box, then **Plugins**, then **Add marketplace**.
2. Type `Mohsen-Allani/flop-panda` and add the plugin.
3. Open a new chat. He's in the corner within a few seconds.

From a terminal:

```
claude plugin install flop-panda --marketplace Mohsen-Allani/flop-panda
```

Type `/flop` to send him away, and `/flop` again to call him back. Open chats follow within 10 seconds. To remove him for good, use the same Plugins menu.

## Good to know

- He brings his own night: the Code tab turns dark while he's there, and your own look comes back when he leaves.
- If your system is set to reduce motion, he stays a still picture.
- On my laptop he used about 4% of the graphics chip when calm, up to 28% while playing, and nothing when another window was in front.
- He never reads your chats and sends nothing anywhere. He only hears when Claude starts, stops or waits for you. Three small values stay on your computer: whether he's here, and two times that help him wake up after a restart.
- I've only tried him on Windows so far. If you have a Mac, please tell me how he does.

## What's inside

| File | Role |
|---|---|
| `hooks/register.tsx` | listens to Claude and handles `/flop` |
| `hooks/panda/scene.ts` | how he moves and how he's drawn |
| `hooks/panda/still.ts` | the still picture behind him |
| `hooks/panda/night.ts` | the dark colors |
| `hooks/register.test.tsx` | the tests, run with `claude plugin test .` |

## Say hello

Found a bug, or did he do something funny? [Open an issue](https://github.com/Mohsen-Allani/flop-panda/issues). A star helps other people find him.

Made by [Mohsen Allani](https://github.com/Mohsen-Allani). MIT license. Flop is a fan project and isn't made or endorsed by Anthropic.
