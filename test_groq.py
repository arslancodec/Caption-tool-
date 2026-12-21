"""Step 1 check: send a short Urdu clip to Groq and print the result.
Usage: python test_groq.py samples/clip.mp3
(Talks to Groq directly with the key from .env; the app itself goes through main.py.)"""
import os, sys, json
import httpx
from dotenv import load_dotenv

load_dotenv()
key = os.getenv("GROQ_API_KEY", "").strip()
if not key or key == "paste_your_key_here":
    sys.exit("GROQ_API_KEY is not set in .env")
path = sys.argv[1]
with open(path, "rb") as f:
    r = httpx.post(
        "https://api.groq.com/openai/v1/audio/transcriptions",
        headers={"Authorization": f"Bearer {key}"},
        data={"model": "whisper-large-v3", "language": "ur", "temperature": "0",
              "response_format": "verbose_json",
              "timestamp_granularities[]": ["word", "segment"]},
        files={"file": (os.path.basename(path), f)}, timeout=300)
print("HTTP", r.status_code)
j = r.json()
if r.status_code != 200:
    sys.exit(json.dumps(j, ensure_ascii=False, indent=2))
print("TEXT:", j.get("text"))
print("words:", len(j.get("words", [])), "segments:", len(j.get("segments", [])))
for w in j.get("words", [])[:15]:
    print(f'{w["start"]:7.2f} {w["end"]:7.2f}  {w["word"]}')
