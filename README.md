# Branded Frames

QR-code event photo app. Guests add a branded frame to a photo and post it (no login). Organizers sign in with one password, approve posts, and run a big-screen slideshow.

## Run locally
    npm install
    ADMIN_PASSWORD=choose-a-password npm start
    # open http://localhost:3000/#organizer

## Deploy on Render
1. Push this folder to a GitHub repo.
2. Render: New > Blueprint > pick the repo (uses render.yaml). Enter ADMIN_PASSWORD when asked.
3. Open https://YOUR-APP.onrender.com/#organizer, create an event, print the QR.

Data lives in DATA_DIR (db.json plus img/). On Render, the disk in render.yaml keeps it between deploys (needs a paid plan). Railway and Fly.io work too: mount a volume and set DATA_DIR to it.

## Notes
- Use HTTPS (hosts provide it); the in-page camera only works on HTTPS.
- Posts need approval before photos are public. Pending photos are only served to the organizer.
- Rate limit: 12 posts per 10 minutes per IP; 100 posts per event.
