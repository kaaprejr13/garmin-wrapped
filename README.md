# Garmin Wrapped 2026

Your 2026 from your own Garmin data: first a story, then a dashboard to explore.

It runs on your computer and shows only your data. Nothing is uploaded anywhere.
Available in English and Slovenian (*na voljo tudi v slovenščini*).

![The cycling chapter with a route map, distance by month and climbing measured in Triglavs](docs/images/cycling.jpg)

| | |
|---|---|
| ![Dashboard overview with hours per week and all sessions](docs/images/overview.jpg) | ![Map with every route of the year](docs/images/routes.jpg) |
| ![Muscle map with hard sets per muscle](docs/images/muscles.jpg) | ![Sleep, HRV and resting heart rate over the year](docs/images/body.jpg) |
| ![Running chapter with the fastest 1, 5 and 10 km](docs/images/running.jpg) | ![Replay of the year with map, totals and calendar](docs/images/replay.jpg) |
| ![The tennis chapter in Slovenian](docs/images/slovenian.jpg) | |

The pictures show the made-up sample year that comes with the app.

## 1. Start the app

On GitHub, choose **Code**, then **Download ZIP**. Unzip it first, for example into Documents. Then double-click:

- **Windows:** `Start Garmin Wrapped.bat`
- **Mac:** `Start Garmin Wrapped.command`

The first start takes a minute or two. After that, your browser opens by itself.
Keep the small text window open while you use the app, and close it to stop.

**No Python on your computer?** The app tells you and opens the download page.
On Windows, tick **Add python.exe to PATH** in the installer's first window, then double-click the file again.

**A security warning?** Computers warn about files from the internet. Go on only if you trust whoever sent it.

- Windows: choose **More info**, then **Run anyway**.
- Mac: open **System Settings > Privacy & Security**, scroll down and choose **Open Anyway**.

Want to look around first? Choose **Open sample data** for a made-up year.

## 2. Get your Garmin key

The key lets the app read your Garmin data. It is free, and each person needs their own.

1. Open [Personal API Key in Garmin Connect](https://connect.garmin.com/app/settings/personalApiToken) and sign in.
2. Choose **Create Key**.
3. Read and accept the terms.
4. Choose how long the key should work. One year is the longest.
5. Choose **Create**.
6. **Copy the key now.** Garmin shows it only once. If you missed it, delete that key and create a new one.

## 3. Add the key to the app

1. Paste the key into the box **Personal API key**.
2. Choose **Connect**.
3. Wait for the progress bar. The first time can take several minutes, because every route is a separate download.
   You can stop and continue later.
4. Choose **Open my year**.

Can't see the box? Choose the watch icon, the last one in the bar at the bottom.

**Keep the key private.** Anyone who has it can read your Garmin data. You can delete it at any time on the same Garmin page.
When it expires, the app tells you, and you add a new one the same way.

After 31 December, choose the watch icon and **Sync now** once more to get the last days.

## Getting around

| To do this | Do this |
|---|---|
| Move through the story | Arrow keys, Space, or click the background |
| Open the dashboard | Any icon in the bar at the bottom. **GW** goes back to the story |
| See an exact value | Point at any chart |
| See one activity | Click it in a list or on the map |
| Watch the year build up | The play icon |
| Save the year as a short video | The play icon, then **Save as video**. Works in Chrome and Edge |
| Save a card as a picture | The share icon, while in the story |
| Switch between English and Slovenian | **SL** or **EN** in the bar at the bottom |
| Read numbers instead of charts | The table icon |
| Choose the highlight of your year | The picture icon, then type part of its name, or a title and date: `Island trip @ 2026-08-15` |

Shared pictures and videos hide the first and last 500 m of every route, so they don't show where you live.
If a route passes your home halfway, that part is still visible, so look before you share.

**Your own photos (optional):** the app paints its own landscapes. To see your pictures instead, put them in the
`photos` folder and reload the page. Each screen picks one taken around the same time.

## If something goes wrong

- **"Garmin refused this key"**: it expired, was deleted, or wasn't copied completely. Create a new one.
- **The year starts late**: Garmin only has what was recorded with a Garmin device or added to Garmin Connect. The story says where your data begins.
- **Something is missing after a sync**: the connection screen lists what was skipped. Sync again later.
- **The map has no background**: you are offline. Routes are still drawn.
- **The page doesn't load**: the text window was closed. Start the app again.

## Your data

| What | Where |
|---|---|
| Your key | `.env` |
| Garmin data, routes and settings | `data` folder |
| Your photos | `photos` folder |

Delete those and everything about you is gone from this computer. The app contacts only Garmin, and OpenStreetMap for
map backgrounds. OpenStreetMap can see which areas you look at, but not your routes.

**Giving the app to someone else?** Never send your own folder: it holds your key and your data. Run
`python tools/pack_for_friend.py` and send the ZIP it makes.

## How numbers are counted

- An activity belongs to the day it started. Weeks start on Monday.
- Two devices recording the same outing count once.
- Ski lifts never count as distance or climbing.
- Garmin doesn't record how hard a set was, so every strength set your watch recorded counts as a hard set.
- Tennis and gym count time, not distance.
- If Garmin has nothing before a later date, the story starts there and says so.
- A sport gets its own chapter from 5 sessions on.
- Fastest times are the best stretch inside any run, as Garmin measured them. Pauses count.

---

### For developers

Python (FastAPI, SQLite) in `backend`, React and TypeScript in `frontend`. All numbers come from `backend/stats.py`.

- Start from a terminal: `python start.py`
- Tests: `.venv/Scripts/python -m pip install pytest httpx`, then `.venv/Scripts/python -m pytest` (macOS: `.venv/bin/python`)
- Rebuild the pages after changing `frontend/src`: needs Node.js 22 or newer, then `npm install` and `npm run build` in `frontend`
- `python tools/probe.py` reports what the Garmin API returns for the key in `.env`, without showing personal values

## Licence

The code is under the [MIT licence](LICENSE): use it, change it and share it, as long as the licence text stays with it.
The Geist fonts and Mediabunny, which makes the videos, come with their own licences, in `frontend/public/licenses`. Map data is © OpenStreetMap contributors.

This is a personal project. It is not made or endorsed by Garmin.
