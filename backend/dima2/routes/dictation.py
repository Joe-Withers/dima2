from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from .. import db, dictation, tmux

router = APIRouter()

MAX_AUDIO = 30 * 60 * dictation.SAMPLE_RATE * 2  # half an hour of 16-bit samples


@router.post("/dictation/warm")
def warm(background: BackgroundTasks):
    """Called when recording starts, so the model is ready by the first pause."""
    background.add_task(dictation.warm)
    return {"downloaded": dictation.is_downloaded()}


@router.post("/dictation/unload", status_code=204)
def unload():
    """Called when a dictation is finished or cancelled; pausing keeps the model for the next clip."""
    dictation.unload()


@router.post("/dictation/transcribe")
async def transcribe(request: Request):
    """The body is raw 16 kHz mono 16-bit PCM."""
    pcm = await request.body()
    if len(pcm) % 2 or len(pcm) > MAX_AUDIO:
        raise HTTPException(400, "expected up to 30 minutes of 16-bit audio")
    try:
        return {"text": await run_in_threadpool(dictation.transcribe, pcm)}
    except Exception as e:  # mostly the model download: offline, disk full
        raise HTTPException(503, f"speech model unavailable: {e}")


class Transcript(BaseModel):
    text: str


@router.post("/dictation/clean")
def clean(body: Transcript):
    """Falls back to the raw transcript, so what was said is never lost."""
    cleaned = dictation.clean(body.text)
    return {"text": cleaned or body.text, "cleaned": cleaned is not None}


class TypeIn(BaseModel):
    text: str
    force: bool = False


@router.post("/sessions/{id}/type", status_code=204)
def type_into_session(id: int, body: TypeIn):
    """Put text in the session's prompt without submitting it."""
    with db.connect() as conn:
        session = db.get(conn, "sessions", id)
    if session["agent_state"] == "needs_input" and not body.force:
        raise HTTPException(409, "the agent is waiting for an answer")  # typing now could pick one
    state = tmux.states().get(id)
    if not state or not state["alive"]:
        raise HTTPException(410, "the session has ended")
    try:
        tmux.type_text(id, body.text, multiline=state["command"] == "claude")
    except RuntimeError as e:
        raise HTTPException(410, f"could not reach the session: {e}")
