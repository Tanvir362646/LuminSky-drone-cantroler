import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Languages,
  Maximize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  Video,
  VolumeX,
} from "lucide-react";
import { AmbientShowAudio } from "./engine/ambientSynth";
import {
  DroneShowEngine,
  getStageForTime,
  TIMELINE,
} from "./engine/droneShowEngine";
import { buildPortraitCloud } from "./engine/portraitBuilder";
import {
  createSamplePortraitCanvas,
  type SamplePresetId,
} from "./engine/samplePortraits";
import { LiveTranslationPanel } from "./components/LiveTranslationPanel";
import {
  ShowControls,
  type AspectPreset,
  type ShowConfig,
} from "./components/ShowControls";

const DEFAULT_CONFIG: ShowConfig = {
  targetDrones: 5500,
  colorMode: "warm",
  bgMode: "auto",
  darkCut: 16,
  invert: false,
  captionText: "",
  aspect: "16:9",
  loop: true,
};

const STAGE_JUMPS = [
  { label: "Launch", time: 0.2 },
  { label: "Vortex", time: 3.6 },
  { label: "Sphere", time: 9.8 },
  { label: "Morph", time: 14.0 },
  { label: "Portrait", time: 18.4 },
] as const;

const SHOW_LOOP_DURATION = 36.0;

function getRenderDimensions(aspect: AspectPreset): { w: number; h: number } {
  switch (aspect) {
    case "9:16":
      return { w: 540, h: 960 };
    case "1:1":
      return { w: 720, h: 720 };
    case "4:3":
      return { w: 960, h: 720 };
    case "16:9":
    default:
      return { w: 1120, h: 630 };
  }
}

export default function App() {
  const [config, setConfig] = useState<ShowConfig>(DEFAULT_CONFIG);
  const [activePreset, setActivePreset] = useState<SamplePresetId | "custom">("aurelia");
  const [customPhotoName, setCustomPhotoName] = useState<string | null>(null);
  const [activeDeckTab, setActiveDeckTab] = useState<"controls" | "translate">("controls");
  const [isPlaying, setIsPlaying] = useState(true);
  const [audioOn, setAudioOn] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [displayTime, setDisplayTime] = useState(0);
  const [actualDroneCount, setActualDroneCount] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sourceImageRef = useRef<HTMLImageElement | HTMLCanvasElement | null>(null);
  const engineRef = useRef<DroneShowEngine | null>(null);
  const audioRef = useRef<AmbientShowAudio | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const timeRef = useRef(0);
  const isPlayingRef = useRef(true);
  const configRef = useRef(config);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const id = window.setTimeout(() => setToastMessage(null), 2600);
    return () => clearTimeout(id);
  }, [toastMessage]);

  const dims = useMemo(() => getRenderDimensions(config.aspect), [config.aspect]);

  // Rebuild portrait point cloud when source image or portrait options change
  const rebuildCloud = useCallback(
    (src: HTMLImageElement | HTMLCanvasElement, cfg: ShowConfig) => {
      const cloud = buildPortraitCloud(src, {
        targetDrones: cfg.targetDrones,
        colorMode: cfg.colorMode,
        bgMode: cfg.bgMode,
        darkCut: cfg.darkCut,
        invert: cfg.invert,
        captionText: cfg.captionText,
      });
      setActualDroneCount(cloud.count);

      if (!engineRef.current) {
        const d = getRenderDimensions(cfg.aspect);
        engineRef.current = new DroneShowEngine(d.w, d.h, cloud, 7);
      } else {
        engineRef.current.setPortraitCloud(cloud);
      }
    },
    []
  );

  // Initialize default sample portrait once
  useEffect(() => {
    const sample = createSamplePortraitCanvas("aurelia");
    sourceImageRef.current = sample;
    rebuildCloud(sample, configRef.current);
  }, [rebuildCloud]);

  // Handle config updates that require rebuilding the point cloud
  useEffect(() => {
    if (!sourceImageRef.current) return;
    rebuildCloud(sourceImageRef.current, config);
  }, [
    config.targetDrones,
    config.colorMode,
    config.bgMode,
    config.darkCut,
    config.invert,
    config.captionText,
    rebuildCloud,
  ]);

  // Handle canvas aspect ratio resize
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.resize(dims.w, dims.h);
    }
  }, [dims.w, dims.h]);

  // Main 60 FPS animation loop
  useEffect(() => {
    let rafId = 0;
    let lastPerf = performance.now();
    let uiSyncAccum = 0;

    const frame = (now: number) => {
      const dt = Math.min((now - lastPerf) / 1000, 0.05);
      lastPerf = now;

      if (isPlayingRef.current) {
        timeRef.current += dt;
        if (configRef.current.loop && timeRef.current > SHOW_LOOP_DURATION) {
          timeRef.current = 0;
          engineRef.current?.clearTrails();
        }
      }

      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (canvas && engine) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          engine.render(ctx, timeRef.current, isPlayingRef.current ? dt : 0);
        }
      }

      uiSyncAccum += dt;
      if (uiSyncAccum >= 0.08) {
        uiSyncAccum = 0;
        setDisplayTime(timeRef.current);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleRestart = useCallback(() => {
    timeRef.current = 0;
    setDisplayTime(0);
    engineRef.current?.clearTrails();
    setIsPlaying(true);
  }, []);

  const handleSeek = useCallback((newTime: number) => {
    timeRef.current = Math.max(0, Math.min(SHOW_LOOP_DURATION, newTime));
    setDisplayTime(timeRef.current);
    engineRef.current?.clearTrails();
  }, []);

  const handleScreenshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `luminsky-drone-show-${Math.round(timeRef.current * 10)}.png`;
    a.click();
    showToast("Saved PNG snapshot");
  }, [showToast]);

  const handleToggleFullscreen = useCallback(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }, []);

  const handleToggleAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new AmbientShowAudio();
    }
    if (audioOn) {
      audioRef.current.stop();
      setAudioOn(false);
    } else {
      audioRef.current.start();
      setAudioOn(true);
    }
  }, [audioOn]);

  useEffect(() => {
    return () => {
      audioRef.current?.stop();
    };
  }, []);

  const handleToggleRecord = useCallback(() => {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined") {
      showToast("Video recording is not supported in this browser");
      return;
    }

    const stream = canvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "luminsky-drone-show.webm";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Exported drone show video");
    };

    recorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
    showToast("Recording sky canvas...");
  }, [isRecording, showToast]);

  // Keyboard shortcuts matching Python script (SPACE, R, F, S)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        handleRestart();
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        handleScreenshot();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRestart, handleScreenshot, handleToggleFullscreen]);

  const handleSelectPreset = useCallback(
    (preset: SamplePresetId) => {
      const sample = createSamplePortraitCanvas(preset);
      sourceImageRef.current = sample;
      setActivePreset(preset);
      setCustomPhotoName(null);
      rebuildCloud(sample, configRef.current);
      handleRestart();
    },
    [handleRestart, rebuildCloud]
  );

  const handleUploadPhoto = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          sourceImageRef.current = img;
          setActivePreset("custom");
          setCustomPhotoName(file.name);
          rebuildCloud(img, configRef.current);
          handleRestart();
          showToast(`Loaded ${file.name}`);
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    },
    [handleRestart, rebuildCloud, showToast]
  );

  const handleProjectToSky = useCallback(
    (text: string) => {
      setConfig((prev) => ({ ...prev, captionText: text }));
      // Jump to portrait shimmer if currently before morph completes so user immediately sees it
      if (timeRef.current < TIMELINE.T_FACE_FORMED) {
        handleSeek(TIMELINE.T_FACE_FORMED + 0.2);
      }
      showToast(`Projected "${text}" into sky`);
    },
    [handleSeek, showToast]
  );

  const stage = getStageForTime(displayTime);

  return (
    <div className="min-h-screen flex flex-col bg-[#03040c] text-slate-100">
      {/* Three-Zone Top Bar */}
      <header className="h-14 px-6 border-b border-white/10 bg-[#050714]/90 backdrop-blur-md flex items-center justify-between gap-8 shrink-0">
        <a
          href="/"
          className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
        >
          LuminSky
        </a>

        <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-400">
          {STAGE_JUMPS.map((item) => {
            const isCurrent =
              (item.label === "Launch" && stage === "Launch") ||
              (item.label === "Vortex" && stage === "Vortex") ||
              (item.label === "Sphere" &&
                (stage === "Sphere Morph" || stage === "Celestial Sphere")) ||
              (item.label === "Morph" && stage === "Portrait Morph") ||
              (item.label === "Portrait" && stage === "Portrait Shimmer");
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleSeek(item.time)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
                  isCurrent
                    ? "text-amber-300 border-amber-400"
                    : "border-transparent hover:text-slate-100"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Photo
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadPhoto(f);
              e.target.value = "";
            }}
            className="sr-only"
          />
        </div>
      </header>

      {/* Two-Zone Studio Workspace */}
      <main className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Left/Center Dominant Night-Sky Stage */}
        <section
          ref={stageContainerRef}
          className="flex-1 relative flex flex-col items-center justify-center bg-[#020309] p-4 lg:p-6 min-h-[420px] overflow-hidden"
        >
          {/* Minimal Floating Stage Info */}
          <div className="absolute top-4 left-4 z-10 flex items-center gap-2 text-xs text-slate-300 bg-black/50 backdrop-blur-sm border border-white/10 rounded-lg px-3 py-1.5 pointer-events-none">
            <span className="font-medium text-amber-300">{stage}</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {displayTime.toFixed(1)}s
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              {actualDroneCount.toLocaleString()} drones
            </span>
          </div>

          {toastMessage && (
            <div className="absolute top-4 right-4 z-20 rounded-lg bg-slate-900/95 border border-amber-400/40 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-lg">
              {toastMessage}
            </div>
          )}

          {/* Drone Show Canvas */}
          <div className="relative flex items-center justify-center w-full h-full max-h-[calc(100vh-170px)]">
            <canvas
              ref={canvasRef}
              width={dims.w}
              height={dims.h}
              className="max-w-full max-h-full rounded-xl border border-white/10 shadow-2xl shadow-black/80 bg-[#03040c]"
              style={{ aspectRatio: `${dims.w} / ${dims.h}` }}
            />
          </div>

          {/* Floating Playback & Timeline Bar */}
          <div className="mt-4 w-full max-w-4xl bg-black/60 backdrop-blur-md border border-white/10 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-3 z-10">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                title={isPlaying ? "Pause (Space)" : "Play (Space)"}
                className="p-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 transition-colors cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                title="Restart show (R)"
                className="p-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-slate-200 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Scrubber */}
            <div className="flex-1 min-w-[160px] flex items-center gap-3">
              <input
                type="range"
                aria-label="Show timeline"
                min={0}
                max={SHOW_LOOP_DURATION}
                step={0.1}
                value={Math.min(SHOW_LOOP_DURATION, displayTime)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                className="w-full cursor-pointer"
              />
              <span className="font-mono text-xs tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                {displayTime.toFixed(1)}s / {SHOW_LOOP_DURATION.toFixed(0)}s
              </span>
            </div>

            {/* Utility Actions */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleAudio}
                title={audioOn ? "Mute ambient soundtrack" : "Play ambient soundtrack"}
                className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                  audioOn
                    ? "bg-amber-400/20 border-amber-400/40 text-amber-300"
                    : "bg-slate-900/90 border-white/10 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {audioOn ? (
                  <Music className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={handleScreenshot}
                title="Save PNG snapshot (S)"
                className="p-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-slate-300 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleToggleRecord}
                title={isRecording ? "Stop video recording" : "Record WebM video"}
                className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isRecording
                    ? "bg-rose-500/90 border-rose-400 text-white"
                    : "bg-slate-900/90 border-white/10 text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Video className="w-4 h-4" />
                <span>{isRecording ? "Stop Rec" : "Record"}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                title="Fullscreen (F)"
                className="p-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-slate-300 transition-colors cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Right Studio Control & Live Translation Deck */}
        <aside className="w-full lg:w-[380px] border-t lg:border-t-0 lg:border-l border-white/10 bg-[#070914] flex flex-col shrink-0">
          {/* Segmented Mode Tabs */}
          <div className="p-4 border-b border-white/10">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-900 border border-white/10">
              <button
                type="button"
                onClick={() => setActiveDeckTab("controls")}
                className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeDeckTab === "controls"
                    ? "bg-slate-800 text-amber-300 shadow-sm"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Choreography
              </button>
              <button
                type="button"
                onClick={() => setActiveDeckTab("translate")}
                className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeDeckTab === "translate"
                    ? "bg-slate-800 text-amber-300 shadow-sm"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                <Languages className="w-3.5 h-3.5" />
                Live Translate
              </button>
            </div>
          </div>

          {/* Panel Body */}
          <div className="flex-1 overflow-y-auto p-5">
            {activeDeckTab === "controls" ? (
              <ShowControls
                config={config}
                activePreset={activePreset}
                customPhotoName={customPhotoName}
                actualDroneCount={actualDroneCount}
                onConfigChange={(patch) =>
                  setConfig((prev) => ({ ...prev, ...patch }))
                }
                onSelectPreset={handleSelectPreset}
                onUploadPhoto={handleUploadPhoto}
                onResetDefaults={() => {
                  setConfig(DEFAULT_CONFIG);
                  handleSelectPreset("aurelia");
                }}
              />
            ) : (
              <LiveTranslationPanel onProjectToSky={handleProjectToSky} />
            )}
          </div>

          <footer className="px-5 py-3 border-t border-white/10 text-xs text-slate-400 flex items-center justify-between">
            <span>LuminSky Drone Show</span>
            <span>Created by <span className="text-slate-200 font-medium">Tanvir Rahman</span></span>
          </footer>
        </aside>
      </main>
    </div>
  );
}
