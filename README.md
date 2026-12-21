# Chitta & Kala Productions

A subtitle studio for Urdu videos.

Upload a video of someone speaking Urdu. The app writes subtitles in **Roman Urdu** with full, clear spelling
(for example `aaj main Badshahi Masjid mein ghoomne aaya`) or in the original **Urdu script** (اردو), lets you edit
them, and exports an MP4 with the subtitles burned in, plus an `.srt` file. You can switch between the two languages at any time.

- **Your picture never leaves your computer.** The browser reads the video and draws the subtitles itself
  (Mediabunny). Only the *sound* (16 kHz mono) goes to Groq, through the local Python server.
- **Your Groq key stays on the server** in `.env`. It is never sent to the browser.
- The server listens only on `127.0.0.1`.

## Putting it online for friends (free, no server)

The `static` folder is a complete website, so it can be hosted as plain files, for example with **GitHub Pages**
(this repo includes `.github/workflows/pages.yml`):

1. Push to GitHub. In the repo open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Open the **Actions** tab, wait for "Deploy to GitHub Pages" to finish (re-run it with **Run workflow** if it ran
   before Pages was switched on). The site is then at `https://YOUR-NAME.github.io/REPO-NAME/`.

With no Python server behind the page, the app switches to **browser mode** on its own: each person pastes **their own**
free Groq key (console.groq.com/keys) in the box that appears. The key is stored only in that browser and is sent only
to Groq, and the video still never leaves the computer. Your own key is never in the site. (With the Python server,
as described above, the key stays on the server and the page never sees it.)

## What you need

- Python 3.10 or newer
- A free Groq API key: https://console.groq.com/keys
- Google Chrome or Microsoft Edge (recommended; see "Browsers" below)
- Internet access (for Groq and to load the Mediabunny library from jsDelivr)

## Setup

Open a terminal in this folder.

### Windows (PowerShell)

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

If PowerShell blocks the activate script, run `Set-ExecutionPolicy -Scope Process RemoteSigned` first.
(Command Prompt: use `.venv\Scripts\activate.bat` and `copy .env.example .env`.)

### macOS and Linux

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

### Add your key (all systems)

Open `.env` in a text editor and replace `paste_your_key_here` with your key:

```
GROQ_API_KEY=gsk_...
```

`.env` is listed in `.gitignore`, so it is not committed.

## Run

With the virtual environment active:

```
uvicorn main:app --reload
```

Then open http://127.0.0.1:8000 in your browser. (uvicorn binds to 127.0.0.1 by default. Do not add `--host 0.0.0.0`.)
After you change `.env`, restart uvicorn so it reads the new key.

## Using it

1. **Add a video.** Drop it anywhere on the page or press **Choose a video**. It plays in the preview and a
   timeline with the sound waveform appears underneath.
2. Choose the **Subtitle language**: **Roman Urdu** or **اردو** (Urdu script). Urdu is faster because it needs no
   second step; it is exactly what the speech recognition heard. *(Optional, Roman Urdu only)* type names of people and places (for example `Badshahi Masjid, Lahore`).
   They are spelled exactly as you type them. Set **Most words in one subtitle** (default 7), then press
   **Generate subtitles**. Three steps show the progress (sound, listening, writing). **Stop** cancels at any time.
3. **Edit.** Click any subtitle to open it: change the Roman text, the start and end times, **Split** it at the text
   cursor, **Join** it with the next one, or delete it. **Add** puts a new subtitle at the playhead, **Undo**
   (or Ctrl+Z) steps back, and **Generate again** starts over. The original Urdu stays under every line.
   The small **Roman | اردو** switch at the top of the subtitle panel changes which language is shown, edited, burned
   into the video and saved in the `.srt` at any time. If you generated Urdu and then switch to Roman, press
   **Write missing lines** to create the Roman Urdu. The other language is always shown under each line.
4. **Timeline.** Click or drag to move the playhead, click a block to jump to that subtitle, use the **Zoom**
   slider (or Ctrl + mouse wheel) to zoom in. Switch the timeline to **Words** to see every word as its own block:
   drag the left edge of a word to change when it is highlighted (one drag is one undo step). The highlighted part of the waveform is the selected subtitle.
5. **Style tab.** Pick a **template** (64 in all, with category filters). *Classic* templates are plain subtitles
   (white with black edge, yellow, black box, chat bubble). The animated ones follow the speech word by word, using
   the word timing from the speech recognition:
   - **Highlight:** Pulse, Karaoke, Fill (colour sweeps across the word), Highlighter, Swipe (marker stroke), Circle
     (a hand-drawn ring), Underline, Slide In, Typewriter.
   - **Motion:** Drop In, Zoom Punch, Flip, Spin, Blur In, Elastic, Letter Pop, Shake, Glitch, Flicker, Wave.
   - **Impact:** Pop Up, Hard Shadow, Bounce, Sunrise, 3D Pop.
   - **Glow:** Neon, Halo.
   - **Creative:** Script, Pixel, Editorial, Sticker, Rainbow (each letter cycles colour), Teletype, Gilded.
   - **Stacked:** Billboard, Oriel, Lantern, Oculus, Retro 3D, Zigzag, Duotone, Handwritten, Blush, Magazine,
     Outlined, Tilt, Neon Stack, Blocks. These put the keywords of a subtitle big and the small filler words
     (main, mein, ka, hai…) small, in several rows, and reveal them word by word.
   - **Behind subject:** Backdrop, Atrium (text on an arch), Smile (text on a curve), 3D Wall, Echo, Zoom Behind,
     Drop Behind, Gilded Behind, Neon Wall, Script Behind, Outline Behind, Block Behind. The keyword being spoken is
     drawn huge, and the people in the picture are cut out and placed in front of it, so the word appears to sit
     behind them. The whole line is shown small in front. Use **Big word height** to line the word up with the
     person. **Subject detection** has two modes: *Fast* and *Accurate* (follows outlines better, but several times
     slower).

   Hover a template to see it move. Animated templates also have colour **Variants** (Cyan, Violet, Lime, Rose, Gold).
   You can also change the text color, the size and the height from the bottom, and for Classic templates the writing
   style (Modern, Heavy, Rounded, Classic, Handwriting, Typewriter, plus Bold and Italic). Urdu subtitles use Nastaliq
   or Naskh and work with every template. **My presets** saves your current template, variant, colors and size under a
   name so you can reuse it. Dark text gets a light box or bubble and light text a dark one, so it always stays
   readable. The preview, the thumbnails and the exported video all use the same drawing code, so they match.
6. **Titles tab.** Add graphics that sit on the video for a few seconds. Press **Add text**, or pick one of 29 animated
   titles, grouped as Titles (Text, Big Word, Headline, Quote, Framed Text, Bounce Blocks, Neon Sign), Numbers (Big
   Number that counts up, Stat Bar, Versus, Star Rating, Countdown), Lists (List, Checklist, Acronym, Step), Name tags
   (Name Bracket, Lower Third, Location Tag, Contact Card), Buttons (Follow Button, Notification Bell, Like Comment
   Share, Save This, Arrow Callout) and Offers (Price Tag, Sale Burst, Offer Banner, Info Card). Hover a title to see it
   move; click it to add it at the playhead. Then:
   - Edit its texts, the time it is on screen, its **size**, **angle**, **animation** and **color** (and the font for
     Text and Quote). Titles can be written in Urdu too.
   - **Show as:** a title can sit **on the video**, or be a **full page**: the video is replaced by a background and the
     title animates on it, with your captions shown on the page. Most titles (numbers, lists, quotes, buttons, offers)
     are full pages by default; use **Add as** above the gallery to force one or the other. Page backgrounds: Doodles,
     Grid, Rays, Midnight, Sunset, Ocean, Blurred video and a Solid color. Page transitions: Fade, Wipe and Circle.
     A full page shows as a purple bar on the timeline (a title on the video is orange). The sound keeps playing.
   - **Drag the title on the video** to move it (a dashed box shows it while the Titles tab is open).
   - On the **timeline**, titles have an orange track: drag a bar to move it in time, drag its ends to resize it.
   - For titles on the video, turn on **Behind the person** to put them behind the people in the picture, like the
     behind-subject captions (it uses the same subject detection).
   - **Find numbers in my talk** scans your subtitles for numbers and suggests a Big Number title at the right moment.
   - Delete removes the selected title. Titles are saved with your subtitles, are part of Undo, and are burned into
     the exported video, under your captions.
7. **Export video** (MP4 with the subtitles and titles burned in) or **Download .srt** at the top right.

Keyboard: **Space** play/pause, **Left/Right** jump 1 s (Shift: 5 s), **Ctrl+Z** undo.

Your edits are saved in the browser. If you refresh the page and choose the same video file again, they come back
(use **Start over** to discard them). The top bar shows **Saved** once your latest change is stored.

## How it works

1. The sound is taken out of the video as 16 kHz mono. Audio longer than 5 minutes is cut at quiet moments, each
   part stays under 25 MB, and each part's start time is added back to its timings.
2. Each part goes through the backend to Groq Whisper (`whisper-large-v3`, language `ur`, word and segment timestamps).
3. Words are grouped into subtitles of at most 7 words, starting a new one at pauses over 0.6 s or at the end of a sentence.
4. Lines go to `openai/gpt-oss-120b` in batches of 35 to be written in Roman Urdu, following the spelling rules in
   `static/js/romanize.js`. Missing lines are asked for again.
5. You edit. Then the video is re-encoded in the browser with the subtitles drawn on every frame, keeping the
   original sound when the format allows.

## Notes and limits

- **Writing styles use fonts already on your computer** (with fallbacks), so no font download is needed. A style can look
  slightly different on another computer, but the preview and the export on the same computer always match.
- **Whisper makes mistakes** on Urdu (names, English words, music). The Roman text follows what Whisper heard, so
  fix wrong lines in the list. The names box helps.
- **Rate limits (429):** the app waits the time Groq gives and tries again by itself. Long videos on the free plan may wait a while.
- **Missing or wrong key:** a red banner appears at the top of the page, or an error after pressing Make subtitles.
- **Videos with no sound or only silence** get a clear message instead of subtitles.
- **Phone videos recorded upright** (stored sideways with a rotation flag) are handled. The preview and export come out upright.
- **Export speed** depends on your computer. It re-encodes every frame. A 71 s 1080x1920 60 fps video took
  about 50 s in testing. The export keeps the original resolution and frame rate.
- **Browsers:** Chrome and Edge let you choose where to save and write the file straight to disk, which is best for
  large videos. Other browsers build the MP4 in memory and then download it, so very long or large videos may run out
  of memory there. If the browser's video encoder fails, the app retries and finally switches to the slower software encoder.
- A video the browser cannot play (some HEVC/H.265 files) has no preview, and export may also fail. Convert it to H.264 first.
- The browser downloads the Mediabunny library and the Urdu fonts (Noto Nastaliq Urdu and Noto Naskh Arabic) from
  jsDelivr, so the page needs internet access. The animated templates also use display fonts (Anton, Bebas Neue,
  Montserrat, Poppins, Pacifico, Press Start 2P, Playfair Display, Bangers) loaded the same way. If a font cannot be loaded, your computer's own Arabic-script fonts
  are used instead.
- **Behind subject** uses an AI model that runs on your computer (Google's MediaPipe). The library and a small model
  (about 0.2 MB for Fast, about 3 MB for Accurate) are downloaded once from jsDelivr and Google Storage, so it needs
  internet access the first time. If they cannot be loaded, the Style tab says so and the export stops with a message.
  It finds every person in the frame, not only the speaker. It adds about 25 ms per frame when exporting with Fast
  (a 6-second 1080p60 clip took about 10 s), so a long video takes noticeably longer than other templates.
- Word-by-word timing comes from the speech recognition. Subtitles saved before this feature existed (or lines whose
  word count was changed by editing) spread the time over the words by their length instead; press **Generate again**
  to get exact word timing. Word timing is stored for one word count per line: if you retime words in Roman Urdu
  and the Urdu text has a different number of words, the other language falls back to length-based timing.
- Urdu subtitles are drawn right to left with joined letters, in the preview and in the exported video.

## Files

```
main.py            FastAPI server: serves the page, relays to Groq (holds the key)
requirements.txt   Python packages
.env.example       copy to .env and add your key
static/            the web page (plain HTML, CSS, JavaScript, no build step)
  js/audio.js      sound extraction (16 kHz mono) and splitting at quiet moments
  js/transcribe.js sound -> Groq Whisper -> words with times
  js/group.js      words -> subtitle lines
  js/romanize.js   Urdu lines -> Roman Urdu (the spelling-rules prompt lives here)
  js/render.js     the one subtitle drawing routine (preview and export)
  js/export.js     burns subtitles into an MP4
  js/timeline.js   zoomable timeline with subtitle blocks and waveform
  js/wave.js       audio peaks for the waveform
  js/captions.js   caption templates and the word-by-word animation engine
  js/titles.js     the 29 title graphics and their drawing
  js/compose.js    draws titles, person cut-out and captions in the right order
  js/subject.js    person detection for the Behind subject templates
  js/fonts.js      loads the Urdu and display fonts
  js/ui.js         icons
  js/store.js      edits, undo, saving in the browser
  js/srt.js        .srt file
test_groq.py       optional: send a short audio clip to Groq and print the result
```
