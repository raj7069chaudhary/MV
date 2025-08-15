# Chicken Roads

A tiny browser game: help the chicken cross busy roads and reach the barn. Arrow keys or on-screen D-pad to move. Avoid cars!

## Run locally

- Option 1: Open `index.html` directly in your browser.
- Option 2: Serve the folder and open it at `http://127.0.0.1:8000`:

```bash
cd /workspace/chicken-roads
python3 -m http.server 8000
```

## Controls

- Arrow keys or WASD to move one tile
- P to pause/resume
- Click/touch the on-screen D-pad on mobile

## Notes

- Each successful crossing increases the level and car speed.
- You start with 3 lives. Collide with a car to lose a life. When lives reach 0, press Restart.