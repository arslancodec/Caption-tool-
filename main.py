"""Chitta & Kala Productions - local backend. Holds the Groq key and proxies calls."""
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

BASE = Path(__file__).parent
load_dotenv(BASE / ".env")

GROQ_STT = "https://api.groq.com/openai/v1/audio/transcriptions"
GROQ_CHAT = "https://api.groq.com/openai/v1/chat/completions"

app = FastAPI(title="Chitta & Kala Productions")


def get_key():
    key = os.getenv("GROQ_API_KEY", "").strip()
    if not key or key == "paste_your_key_here":
        return None
    return key


def error(status, code, message, retry_after=None):
    body = {"error": {"code": code, "message": message}}
    if retry_after is not None:
        body["error"]["retry_after"] = retry_after
    return JSONResponse(body, status_code=status)


def relay_error(r: httpx.Response):
    """Turn a Groq error response into a clear error for the page."""
    try:
        msg = r.json().get("error", {}).get("message", r.text[:300])
    except Exception:
        msg = r.text[:300]
    if r.status_code == 401:
        return error(401, "bad_key", "Groq rejected the API key. Check GROQ_API_KEY in .env and restart the server.")
    if r.status_code == 429:
        try:
            wait = float(r.headers.get("retry-after", "")) 
        except ValueError:
            wait = 20.0
        return error(429, "rate_limit", f"Groq rate limit reached: {msg}", retry_after=wait)
    return error(r.status_code, "groq_error", f"Groq error {r.status_code}: {msg}")


@app.get("/api/status")
def status():
    return {"key_set": get_key() is not None}


@app.post("/api/transcribe")
async def transcribe(file: UploadFile = File(...)):
    key = get_key()
    if not key:
        return error(400, "no_key", "GROQ_API_KEY is missing. Put it in the .env file and restart the server.")
    data = await file.read()
    if len(data) > 25 * 1024 * 1024:
        return error(413, "too_big", "Audio part is over 25 MB.")
    form = {
        "model": "whisper-large-v3",
        "language": "ur",
        "temperature": "0",
        "response_format": "verbose_json",
        "timestamp_granularities[]": ["word", "segment"],
    }
    try:
        async with httpx.AsyncClient(timeout=300) as c:
            r = await c.post(
                GROQ_STT,
                headers={"Authorization": f"Bearer {key}"},
                data=form,
                files={"file": (file.filename or "audio.wav", data, file.content_type or "audio/wav")},
            )
    except httpx.HTTPError as e:
        return error(502, "network", f"Could not reach Groq: {e}")
    if r.status_code != 200:
        return relay_error(r)
    return JSONResponse(r.json())


@app.post("/api/chat")
async def chat(payload: dict):
    key = get_key()
    if not key:
        return error(400, "no_key", "GROQ_API_KEY is missing. Put it in the .env file and restart the server.")
    body = {
        "model": "openai/gpt-oss-120b",
        "messages": payload.get("messages", []),
        "temperature": 0,
    }
    if not payload.get("plain"):          # "plain" = ask without strict JSON mode (used after a "Failed to validate JSON" error)
        body["response_format"] = {"type": "json_object"}
    try:
        async with httpx.AsyncClient(timeout=180) as c:
            r = await c.post(GROQ_CHAT, headers={"Authorization": f"Bearer {key}"}, json=body)
    except httpx.HTTPError as e:
        return error(502, "network", f"Could not reach Groq: {e}")
    if r.status_code != 200:
        return relay_error(r)
    return JSONResponse(r.json())


@app.get("/")
def index():
    return FileResponse(BASE / "static" / "index.html")


app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")
app.mount("/", StaticFiles(directory=BASE / "static"), name="site")      # style.css, js/… (same paths as when hosted as plain files)
