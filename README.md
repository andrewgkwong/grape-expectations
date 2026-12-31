# Grape Expectations

Grapes fall over your camera view. Open your mouth to catch one and close it to
pop it. Eat 12 within a minute.

    npm install
    npm run dev

Open http://localhost:3000. Browsers only allow the camera on `localhost` or
`https`.

Face tracking (MediaPipe) runs in the browser. Camera video is never uploaded
and nothing is saved. The tracker's code and model download from public CDNs
when the page opens.

- `lib/game.ts`: rules, physics and drawing. Difficulty settings are at the top
  and in `spawn()`.
- `lib/face.ts`: reads the mouth from the camera
- `lib/art.ts`: all the artwork, painted on canvas
- `app/game.tsx`: screens and buttons

## Deploying

Import the repository in Vercel. It needs no settings or environment variables.
