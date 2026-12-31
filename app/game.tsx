"use client";

import { useEffect, useRef, useState } from "react";
import { loadFaceTracker } from "@/lib/face";
import { GRAPES_TO_EAT, GrapeGame, ROUND_SECONDS, type Hud } from "@/lib/game";
import { unlockSound } from "@/lib/sound";

const FIRST_HUD: Hud = {
  phase: "landing",
  countdown: 3,
  secondsLeft: ROUND_SECONDS,
  eaten: 0,
  faceVisible: false,
};

function explain(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "The camera is blocked. Allow it in your browser's address bar, then try again.";
  if (name === "NotFoundError") return "No camera found. Plug one in, then try again.";
  if (name === "NotReadableError")
    return "Another app is using the camera. Close it, then try again.";
  return "The game couldn't load. Check your connection, then try again.";
}

function BrushButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="brush" {...props}>
      <svg viewBox="0 0 200 56" preserveAspectRatio="none" aria-hidden="true">
        <path d="M7 17C40 7 92 10 130 6c24-2 48-3 62 3 5 9 1 18 4 28-3 9-22 9-40 11-42 4-92 1-128 5C12 53 5 49 7 41c-5-8 0-16 0-24Z" />
        <path d="M12 23c44-9 110-7 176-11M9 35c52-6 118-2 184-8M20 46c50-5 100-2 150-6" />
      </svg>
      <span>{children}</span>
    </button>
  );
}

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const gameRef = useRef<GrapeGame | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const aliveRef = useRef(false);
  const [hud, setHud] = useState(FIRST_HUD);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    aliveRef.current = true;
    const game = new GrapeGame(canvasRef.current!, videoRef.current!, setHud);
    gameRef.current = game;
    // Fetch the face tracker early so the first round starts quickly.
    loadFaceTracker().catch(() => {});
    return () => {
      aliveRef.current = false;
      game.destroy();
      stopCamera();
    };
  }, []);

  async function play() {
    unlockSound();
    setProblem("");
    setLoading(true);
    try {
      if (!streamRef.current?.active) {
        if (!navigator.mediaDevices) throw new DOMException("", "NotAllowedError");
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        streamRef.current = stream;
        if (!aliveRef.current) return stopCamera();
        videoRef.current!.srcObject = stream;
        await videoRef.current!.play();
      }
      const tracker = await loadFaceTracker();
      if (aliveRef.current) gameRef.current?.start(tracker);
    } catch (error) {
      console.warn("Could not start the game", error);
      stopCamera();
      if (aliveRef.current) setProblem(explain(error));
    } finally {
      setLoading(false);
    }
  }

  function startOver() {
    gameRef.current?.toLanding();
    stopCamera();
  }

  const { phase, secondsLeft, eaten } = hud;
  const clock = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;
  const hint = !hud.faceVisible
    ? "move so the camera can see your face"
    : eaten === 0
      ? "open wide to catch a grape, close to pop it"
      : "";

  return (
    <main className="stage" data-phase={phase}>
      <video ref={videoRef} className="camera" playsInline muted aria-hidden="true" />
      <canvas ref={canvasRef} className="canvas" aria-hidden="true" />

      {phase === "landing" && (
        <section className="landing">
          <h1>grape expectations</h1>
          <BrushButton onClick={play} disabled={loading}>
            {loading ? "one moment…" : "make a wish"}
          </BrushButton>
          <p role="status" className={problem ? "note problem" : "note"}>
            {problem ||
              "Catch 12 falling grapes with your mouth in one minute. Your camera video never leaves this device."}
          </p>
        </section>
      )}

      {phase !== "landing" && <h1 className="wish">make a wish</h1>}

      {phase === "countdown" && (
        <div className="count" key={hud.countdown}>
          {hud.countdown}
        </div>
      )}

      {(phase === "countdown" || phase === "playing") && hint && (
        <p className="hint" role="status">
          {hint}
        </p>
      )}

      {phase === "playing" && (
        <div className="score" data-hurry={secondsLeft <= 10}>
          <span className="timer" role="timer" key={secondsLeft <= 10 ? secondsLeft : "calm"}>
            {clock}
          </span>
          <div className="progress">
            <span>
              {eaten} of {GRAPES_TO_EAT} grapes
            </span>
            <div
              className="bar"
              role="progressbar"
              aria-label="Grapes eaten"
              aria-valuemin={0}
              aria-valuemax={GRAPES_TO_EAT}
              aria-valuenow={eaten}
            >
              {Array.from({ length: GRAPES_TO_EAT }, (_, i) => (
                <i key={i} data-full={i < eaten} />
              ))}
            </div>
          </div>
        </div>
      )}

      {(phase === "won" || phase === "lost") && (
        <section className="card" role="alert">
          <h2>{phase === "won" ? "happy new year!" : "time’s up!"}</h2>
          <p>
            {phase === "won"
              ? `12 grapes in ${ROUND_SECONDS - secondsLeft} seconds`
              : `you ate ${eaten} of ${GRAPES_TO_EAT} grapes`}
          </p>
          <BrushButton onClick={play} disabled={loading}>
            {phase === "won" ? "make another wish" : "try again"}
          </BrushButton>
          <BrushButton onClick={startOver}>start over</BrushButton>
        </section>
      )}
    </main>
  );
}
