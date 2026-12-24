# Loose Surface

Browser rally game. Drive the Kova RS hatchback down one gravel forest stage, against the clock and a ghost of your best run.

No install. Open the live page, or open `index.html` in a desktop browser.

## Play

- Live: https://towapoman.github.io/loose-surface/
- Local: open `index.html`

Keyboard: arrows or WASD to drive, Space for handbrake, C to change camera, R to reset, Esc to pause.

Graphics: Options has Fast, Balanced, Sharp and Ultra. Each one lowers or raises the resolution by itself to stay smooth.

Handling: Options has a six-step scale, from Raw and Sim to Arcade. Balanced is the default. No step steers or brakes for you. From Firm to Arcade, slides are smoothed: a tap of the handbrake loosens the rear, then the steering keys set the angle. Steer into the corner to open the drift, the other way to close it, or alternate to hold it; a second tap swings the car wider. You can change it mid-stage from the pause menu. Each step keeps its own best time and ghost; a run counts for the easiest step used.

Crash damage: Options has Full, Looks only and Off. With Full, hard hits also bend the steering, weaken the engine and can tear off a wheel. R puts the car back on the road and repairs the mechanics for extra seconds; the dents stay until you restart.

## Work on it

Source lives in `src/`. Textures, sky, fonts, and Three.js live in `assets/`.

Rebuild the single-file game:

```bash
python build.py
```

That writes `Loose Surface.html` and `index.html`.
