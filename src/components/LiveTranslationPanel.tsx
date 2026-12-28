import { useCallback, useEffect, useRef, useState } from "react";
import { Languages, Mic, MicOff, Sparkles, Square, Trash2, Volume2, VolumeX } from "lucide-react";
import {
  computeRmsLevel,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
} from "../utils/pcmAudio";

const TARGET_LANGUAGES = [
  { code: "es", label: "Spanish (Español)" },
  { code: "fr", label: "French (Français)" },
  { code: "de", label: "German (Deutsch)" },
  { code: "ja", label: "Japanese (日本語)" },
  { code: "ko", label: "Korean (한국어)" },
  { code: "zh-CN", label: "Chinese Mandarin (中文)" },
  { code: "hi", label: "Hindi (हिन्दी)" },
  { code: "bn", label: "Bengali (বাংলা)" },
  { code: "ar", label: "Arabic (العربية)" },
  { code: "pt", label: "Portuguese (Português)" },
  { code: "it", label: "Italian (Italiano)" },
  { code: "ru", label: "Russian (Русский)" },
  { code: "tr", label: "Turkish (Türkçe)" },
  { code: "vi", label: "Vietnamese (Tiếng Việt)" },
  { code: "th", label: "Thai (ไทย)" },
  { code: "id", label: "Indonesian (Bahasa Indonesia)" },
  { code: "nl", label: "Dutch (Nederlands)" },
  { code: "pl", label: "Polish (Polski)" },
  { code: "uk", label: "Ukrainian (Українська)" },
  { code: "en", label: "English" },
];

interface TranscriptTurn {
  id: number;
  input: string;
  output: string;
}

interface LiveTranslationPanelProps {
  onProjectToSky: (text: string) => void;
}

export function LiveTranslationPanel({ onProjectToSky }: LiveTranslationPanelProps) {
  const [targetLang, setTargetLang] = useState("es");
  const [connectionState, setConnectionState] = useState<
    "idle" | "connecting" | "live" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [autoProjectSky, setAutoProjectSky] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [liveInput, setLiveInput] = useState("");
  const [liveOutput, setLiveOutput] = useState("");

  // Refs for callbacks to avoid stale closures
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef(false);
  const isSpeakerMutedRef = useRef(false);
  const autoProjectRef = useRef(false);
  const liveInputRef = useRef("");
  const liveOutputRef = useRef("");
  const turnCounterRef = useRef(1);
  const onProjectRef = useRef(onProjectToSky);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isSpeakerMutedRef.current = isSpeakerMuted;
  }, [isSpeakerMuted]);

  useEffect(() => {
    autoProjectRef.current = autoProjectSky;
  }, [autoProjectSky]);

  useEffect(() => {
    onProjectRef.current = onProjectToSky;
  }, [onProjectToSky]);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const stopSession = useCallback(() => {
    stopPlaybackQueue();

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore close error
      }
      wsRef.current = null;
    }

    setMicLevel(0);
    setConnectionState("idle");
  }, [stopPlaybackQueue]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  const schedulePcm24kChunk = useCallback((base64Audio: string) => {
    if (isSpeakerMutedRef.current) return;
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const pcmFloat = pcm16Base64ToFloat32(base64Audio);
    if (pcmFloat.length === 0) return;

    const audioBuf = ctx.createBuffer(1, pcmFloat.length, 24000);
    audioBuf.copyToChannel(new Float32Array(pcmFloat), 0);

    const node = ctx.createBufferSource();
    node.buffer = audioBuf;
    node.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime, nextStartTimeRef.current);
    node.start(startTime);
    nextStartTimeRef.current = startTime + audioBuf.duration;

    activeSourcesRef.current.add(node);
    node.onended = () => {
      activeSourcesRef.current.delete(node);
    };
  }, []);

  const startSession = useCallback(async () => {
    stopSession();
    setErrorMsg(null);
    setConnectionState("connecting");
    liveInputRef.current = "";
    liveOutputRef.current = "";
    setLiveInput("");
    setLiveOutput("");

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const inputAudioCtx = new AudioCtx({ sampleRate: 16000 });
      const outputAudioCtx = new AudioCtx({ sampleRate: 24000 });
      await inputAudioCtx.resume();
      await outputAudioCtx.resume();
      inputCtxRef.current = inputAudioCtx;
      outputCtxRef.current = outputAudioCtx;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;

      const wsProto = window.location.protocol === "https:" ? "wss" : "ws";
      const wsUrl = `${wsProto}://${window.location.host}/api/live-translate?targetLang=${encodeURIComponent(
        targetLang
      )}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputAudioCtx.createMediaStreamSource(stream);
        const processor = inputAudioCtx.createScriptProcessor(4096, 1, 1);
        sourceNodeRef.current = source;
        processorRef.current = processor;

        // Route through silent gain so ScriptProcessor fires without mic feedback
        const silentGain = inputAudioCtx.createGain();
        silentGain.gain.value = 0;

        processor.onaudioprocess = (ev) => {
          const channel = ev.inputBuffer.getChannelData(0);
          if (isMutedRef.current) {
            setMicLevel(0);
            return;
          }
          setMicLevel(computeRmsLevel(channel));
          if (ws.readyState === WebSocket.OPEN) {
            const audio = float32ToPcm16Base64(channel);
            ws.send(JSON.stringify({ audio }));
          }
        };

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputAudioCtx.destination);
      };

      ws.onmessage = (event) => {
        let msg: {
          status?: string;
          error?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          audio?: string;
          interrupted?: boolean;
          turnComplete?: boolean;
        };
        try {
          msg = JSON.parse(event.data as string);
        } catch {
          return;
        }

        if (msg.error) {
          setErrorMsg(msg.error);
          setConnectionState("error");
          stopSession();
          return;
        }

        if (msg.status === "connected") {
          setConnectionState("live");
        }

        if (msg.interrupted) {
          stopPlaybackQueue();
        }

        if (msg.inputTranscript) {
          liveInputRef.current += msg.inputTranscript;
          setLiveInput(liveInputRef.current);
        }

        if (msg.outputTranscript) {
          liveOutputRef.current += msg.outputTranscript;
          setLiveOutput(liveOutputRef.current);
        }

        if (msg.audio) {
          schedulePcm24kChunk(msg.audio);
        }

        if (msg.turnComplete) {
          const inp = liveInputRef.current.trim();
          const out = liveOutputRef.current.trim();
          if (inp || out) {
            setTurns((prev) => [
              { id: turnCounterRef.current++, input: inp, output: out },
              ...prev.slice(0, 19),
            ]);
            if (autoProjectRef.current && out) {
              onProjectRef.current(out.slice(0, 28));
            }
          }
          liveInputRef.current = "";
          liveOutputRef.current = "";
          setLiveInput("");
          setLiveOutput("");
        }
      };

      ws.onerror = () => {
        setErrorMsg("WebSocket connection error during live translation.");
        setConnectionState("error");
      };

      ws.onclose = () => {
        setConnectionState((prev) => (prev === "error" ? "error" : "idle"));
      };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to access microphone or start live translation.";
      setErrorMsg(message);
      setConnectionState("error");
      stopSession();
    }
  }, [schedulePcm24kChunk, stopPlaybackQueue, stopSession, targetLang]);

  const isRunning = connectionState === "live" || connectionState === "connecting";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Languages className="w-4 h-4 text-amber-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100">
            Live Speech Translation
          </h3>
        </div>
        {connectionState === "live" && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live Audio
          </span>
        )}
      </div>

      <p className="text-xs text-slate-400 leading-relaxed">
        Speak into your microphone for real-time speech-to-speech translation. You can
        also project translated phrases onto the drone sky.
      </p>

      {/* Target language selector */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="target-lang-select"
          className="text-xs font-medium text-slate-300"
        >
          Translate speech into
        </label>
        <select
          id="target-lang-select"
          value={targetLang}
          disabled={isRunning}
          onChange={(e) => setTargetLang(e.target.value)}
          className="w-full rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400/50 disabled:opacity-50"
        >
          {TARGET_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.label}
            </option>
          ))}
        </select>
      </div>

      {/* Primary Action & Audio Controls */}
      <div className="flex items-center gap-2">
        {!isRunning ? (
          <button
            type="button"
            onClick={() => void startSession()}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs px-4 py-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5" />
            Start Translation
          </button>
        ) : (
          <button
            type="button"
            onClick={stopSession}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-rose-500/90 hover:bg-rose-400 text-white font-semibold text-xs px-4 py-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop Session
          </button>
        )}

        <button
          type="button"
          onClick={() => setIsMuted((m) => !m)}
          disabled={!isRunning}
          title={isMuted ? "Unmute microphone" : "Mute microphone"}
          className="p-2.5 rounded-lg bg-slate-900 border border-white/10 text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
        >
          {isMuted ? <MicOff className="w-4 h-4 text-rose-400" /> : <Mic className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => setIsSpeakerMuted((s) => !s)}
          title={isSpeakerMuted ? "Unmute translated audio" : "Mute translated audio"}
          className="p-2.5 rounded-lg bg-slate-900 border border-white/10 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {isSpeakerMuted ? (
            <VolumeX className="w-4 h-4 text-slate-400" />
          ) : (
            <Volume2 className="w-4 h-4 text-amber-300" />
          )}
        </button>
      </div>

      {/* Live Mic Input Level Bar */}
      {isRunning && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{connectionState === "connecting" ? "Connecting..." : isMuted ? "Microphone muted" : "Listening"}</span>
            <span className="font-mono tabular-nums">{Math.round(micLevel * 100)}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden border border-white/5">
            <div
              className="h-full bg-amber-400 transition-all duration-75"
              style={{ width: `${Math.round(micLevel * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Auto-project toggle */}
      <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer select-none pt-1">
        <span>Auto-project translation to drone sky</span>
        <input
          type="checkbox"
          checked={autoProjectSky}
          onChange={(e) => setAutoProjectSky(e.target.checked)}
          className="w-4 h-4 rounded accent-amber-400"
        />
      </label>

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Live partial transcript */}
      {(liveInput || liveOutput) && (
        <div className="rounded-lg border border-amber-400/25 bg-slate-900/70 p-3 flex flex-col gap-1.5">
          {liveInput && (
            <p className="text-xs text-slate-400">
              <span className="text-slate-500 font-medium">You: </span>
              {liveInput}
            </p>
          )}
          {liveOutput && (
            <p className="text-xs text-amber-200 font-medium">
              <span className="text-amber-400/80">Translated: </span>
              {liveOutput}
            </p>
          )}
        </div>
      )}

      {/* Transcript History */}
      <div className="flex items-center justify-between pt-1 border-t border-white/10">
        <span className="text-xs font-medium text-slate-400">
          Transcript History
        </span>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => setTurns([])}
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
        )}
      </div>

      {turns.length === 0 ? (
        <div className="rounded-lg border border-white/5 bg-slate-950/50 px-3 py-4 text-center text-xs text-slate-500">
          Start a session and speak to hear and read live translations.
        </div>
      ) : (
        <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
          {turns.map((turn) => (
            <div
              key={turn.id}
              className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5 flex flex-col gap-1.5"
            >
              {turn.input && (
                <p className="text-xs text-slate-400 leading-snug">{turn.input}</p>
              )}
              {turn.output && (
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs text-amber-200 font-medium leading-snug">
                    {turn.output}
                  </p>
                  <button
                    type="button"
                    onClick={() => onProjectToSky(turn.output.slice(0, 28))}
                    title="Display this translation as sky drone text"
                    className="shrink-0 inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium bg-amber-400/15 text-amber-300 hover:bg-amber-400/25 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    Sky
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
