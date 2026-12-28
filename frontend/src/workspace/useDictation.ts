import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";

/** Where the text goes: a comment box, or a session's prompt. */
type Target = { name: string; box: HTMLTextAreaElement } | { name: string; sessionId: number };

/**
 * off → recording ⇄ paused (through transcribing) → cleaning → off, with the text in its target.
 * "held": there's text, but it couldn't be put in its target. "original": showing the last raw transcript.
 */
export type Phase = "off" | "starting" | "recording" | "transcribing" | "paused" | "cleaning" | "inserting" | "held" | "original";

const SAMPLE_RATE = 16000;

/** Decode a recorded clip to the 16 kHz mono 16-bit samples the backend takes. */
async function toPcm(clip: Blob): Promise<Int16Array<ArrayBuffer>> {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE); // decoding resamples to the context's rate
  const audio = await context.decodeAudioData(await clip.arrayBuffer());
  const pcm = new Int16Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    audio.getChannelData(c).forEach((v, i) => (pcm[i] += (Math.max(-1, Math.min(1, v)) * 32767) / audio.numberOfChannels));
  }
  return pcm;
}

/** Insert at the cursor as if typed, so React sees the change and Ctrl+Z undoes it. */
function insertInBox(box: HTMLTextAreaElement, text: string) {
  box.focus();
  const before = box.value.slice(0, box.selectionStart);
  document.execCommand("insertText", false, (before && !/\s$/.test(before) ? " " : "") + text);
}

/** The comment box an element is, if it is one. The terminal's own input is a textarea too, but isn't one. */
const commentBox = (el: Element | null) => (el instanceof HTMLTextAreaElement && !el.closest(".xterm, .dictation") ? el : null);

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useDictation(session: { id: number; name: string } | null, onTyped: (sessionId: number) => void) {
  const [phase, setPhaseState] = useState<Phase>("off");
  const [text, setTextState] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [box, setBox] = useState<HTMLTextAreaElement | null>(null); // the comment box last used, until it closes or the terminal is used
  const [target, setTarget] = useState<Target | null>(null); // settled by Finish
  const [problem, setProblem] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [waiting, setWaiting] = useState(false); // for the agent's question to be answered
  const [original, setOriginal] = useState<string | null>(null);

  /** Where the text would go now. Follows what's open until Finish. */
  const destination: Target | null =
    target ?? (box?.isConnected ? { name: "comment", box } : session && { name: session.name, sessionId: session.id });

  // Mirrors of the state for async code, which outlives the render it started in.
  const now = useRef({ phase: "off" as Phase, text: "", run: 0 });
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);

  const setPhase = (p: Phase) => ((now.current.phase = p), setPhaseState(p));
  const setText = (t: string) => ((now.current.text = t), setTextState(t));

  /** Recording is over, finished or cancelled: let go of the microphone and the speech model. */
  const release = () => {
    if (stream.current) api.unloadDictation().catch(() => {});
    if (recorder.current?.state === "recording") recorder.current.stop();
    recorder.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  /** Close the panel. Bumping `run` makes any request still in flight for this dictation drop its result. */
  const close = () => {
    now.current.run++;
    release();
    setPhase("off");
    setText("");
    setProblem(null);
    setWaiting(false);
    setTarget(null);
    setBox(null);
  };

  useEffect(() => () => (now.current.run++, release()), []);

  useEffect(() => {
    if (phase !== "recording") return;
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const active = phase !== "off" && phase !== "original";
  useEffect(() => {
    if (!active) return;
    const onFocus = (e: FocusEvent) => {
      const el = e.target as Element;
      if (commentBox(el)) setBox(commentBox(el));
      else if (el.closest(".xterm")) setBox(null);
    };
    document.addEventListener("focusin", onFocus);
    // Closing a comment box fires no event that can be relied on.
    const timer = window.setInterval(() => setBox((b) => (b?.isConnected ? b : null)), 300);
    return () => (document.removeEventListener("focusin", onFocus), window.clearInterval(timer));
  }, [active]);

  function record() {
    stream.current!.getTracks().forEach((t) => (t.enabled = true));
    recorder.current = new MediaRecorder(stream.current!);
    recorder.current.start();
    setProblem(null);
    setPhase("recording");
  }

  async function start() {
    const run = ++now.current.run;
    setText("");
    setSeconds(0);
    setProblem(null);
    setOriginal(null);
    setTarget(null);
    setBox(commentBox(document.activeElement));
    setPhase("starting");
    try {
      if (!navigator.mediaDevices) throw new Error("the browser only allows it on localhost or https");
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (run !== now.current.run) return mic.getTracks().forEach((t) => t.stop());
      stream.current = mic;
    } catch (e) {
      if (run !== now.current.run) return;
      setProblem(`Couldn't use the microphone: ${message(e)}`);
      return setPhase("held");
    }
    record();
    api.warmDictation().then(({ downloaded }) => setDownloading(!downloaded), () => {});
  }

  /** Stop the current clip and add its words to the text. False if dictation was cancelled or it failed. */
  async function pause(): Promise<boolean> {
    const run = now.current.run;
    const rec = recorder.current!;
    setPhase("transcribing");
    const chunks: Blob[] = [];
    await new Promise<void>((done) => {
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => done();
      if (rec.state === "inactive") done(); // the microphone was unplugged
      else rec.stop();
    });
    stream.current?.getTracks().forEach((t) => (t.enabled = false));
    try {
      const { text: heard } = await api.transcribe(await toPcm(new Blob(chunks, { type: rec.mimeType })));
      if (run !== now.current.run) return false;
      setDownloading(false);
      if (heard) setText([now.current.text.trimEnd(), heard].filter(Boolean).join(" "));
      else setProblem("Didn't catch anything in that part.");
      setPhase("paused");
      return true;
    } catch (e) {
      if (run !== now.current.run) return false;
      setProblem(`Couldn't transcribe that part: ${message(e)}`);
      setPhase("paused");
      return false;
    }
  }

  async function finish() {
    const to = destination;
    setTarget(to);
    if (now.current.phase === "recording" && !(await pause())) return setTarget(null);
    const raw = now.current.text.trim();
    if (now.current.phase !== "paused" || !raw) return setTarget(null);
    release();
    const run = now.current.run;
    setProblem(null);
    setPhase("cleaning");
    const result = await api.cleanTranscript(raw).catch(() => ({ text: raw, cleaned: false }));
    if (run !== now.current.run) return;
    setText(result.text);
    if (result.cleaned) setOriginal(raw);
    else {
      // Worth a look before it goes anywhere: it's the ramble, not the tidy version.
      setProblem("Couldn't clean this up, so it's what you said word for word.");
      setTarget(null);
      return setPhase("held");
    }
    await insert(to);
  }

  /** Put the text in its target; waits while the agent is asking something, as typing then could pick an answer. */
  async function insert(to = destination, force = false) {
    const run = now.current.run;
    if (!to) return setPhase("held");
    /** The target is gone: keep the text, and offer the open session instead. */
    const lost = (what: string) => (setTarget(null), setProblem(`${what} was closed before the text went in.`), setPhase("held"));
    setTarget(to);
    setProblem(null);
    setPhase("inserting");
    if ("box" in to) {
      if (!to.box.isConnected) return lost("That comment box");
      insertInBox(to.box, now.current.text);
      return close();
    }
    for (;;) {
      try {
        // The trailing space separates it from whatever is typed or dictated next.
        await api.typeIntoSession(to.sessionId, `${now.current.text.trim()} `, force);
        if (run !== now.current.run) return;
        close();
        return onTyped(to.sessionId);
      } catch (e) {
        if (run !== now.current.run) return;
        if (e instanceof ApiError && (e.status === 404 || e.status === 410)) return lost("That session");
        if (!(e instanceof ApiError && e.status === 409)) {
          setProblem(`Couldn't put it in ${to.name}: ${message(e)}`);
          return setPhase("held");
        }
        setWaiting(true);
        await new Promise((r) => window.setTimeout(r, 1000));
        if (run !== now.current.run) return;
      }
    }
  }

  /** The waiting loop is dropped and the text goes in regardless. */
  const insertAnyway = () => (now.current.run++, setWaiting(false), void insert(target, true));

  const toggle = () => {
    const p = now.current.phase;
    if (p === "off" || p === "original") void start();
    else if (p === "recording") void pause();
    else if (p === "paused") record();
  };

  const showOriginal = () => (setText(original ?? ""), setPhase("original"));

  // Caught on the way down, before the terminal or a comment box (where Ctrl+Enter submits) sees them.
  const keys = useRef({ toggle, finish });
  keys.current = { toggle, finish };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dictating = now.current.phase === "recording" || now.current.phase === "paused";
      const isToggle = e.ctrlKey && e.shiftKey && e.code === "Space";
      const isFinish = dictating && (e.ctrlKey || e.metaKey) && e.key === "Enter";
      if (!isToggle && !isFinish) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (isToggle) keys.current.toggle();
      else void keys.current.finish();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return { phase, text, setText, seconds, destination, problem, downloading, waiting, original, toggle, finish, insert, insertAnyway, close, showOriginal };
}
