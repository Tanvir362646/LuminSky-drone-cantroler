import type { ChangeEvent } from "react";
import { ImagePlus, RotateCcw, Sparkles } from "lucide-react";
import type { BgMode, ColorMode } from "../engine/portraitBuilder";
import { SAMPLE_PRESETS, type SamplePresetId } from "../engine/samplePortraits";

export type AspectPreset = "16:9" | "4:3" | "1:1" | "9:16";

export interface ShowConfig {
  targetDrones: number;
  colorMode: ColorMode;
  bgMode: BgMode;
  darkCut: number;
  invert: boolean;
  captionText: string;
  aspect: AspectPreset;
  loop: boolean;
}

interface ShowControlsProps {
  config: ShowConfig;
  activePreset: SamplePresetId | "custom";
  customPhotoName: string | null;
  actualDroneCount: number;
  onConfigChange: (patch: Partial<ShowConfig>) => void;
  onSelectPreset: (preset: SamplePresetId) => void;
  onUploadPhoto: (file: File) => void;
  onResetDefaults: () => void;
}

export function ShowControls({
  config,
  activePreset,
  customPhotoName,
  actualDroneCount,
  onConfigChange,
  onSelectPreset,
  onUploadPhoto,
  onResetDefaults,
}: ShowControlsProps) {
  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadPhoto(file);
    }
    e.target.value = "";
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Portrait Source */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Subject Portrait</h3>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {actualDroneCount.toLocaleString()} drones
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {SAMPLE_PRESETS.map((preset) => {
            const selected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`flex items-center justify-between px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  selected
                    ? "bg-amber-400/10 border-amber-400/50 text-amber-100"
                    : "bg-slate-900/60 border-white/10 text-slate-300 hover:bg-slate-900 hover:border-white/20"
                }`}
              >
                <span className="text-xs font-medium">{preset.label}</span>
                <span className="text-[11px] text-slate-400">{preset.subtitle}</span>
              </button>
            );
          })}
        </div>

        <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-white/20 bg-slate-900/40 hover:bg-slate-900/80 hover:border-amber-400/40 text-xs font-medium text-slate-200 transition-colors cursor-pointer">
          <ImagePlus className="w-4 h-4 text-amber-400" />
          <span className="truncate">
            {activePreset === "custom" && customPhotoName
              ? `Photo: ${customPhotoName}`
              : "Upload Custom Photo"}
          </span>
          <input
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>
      </section>

      <div className="h-px bg-white/10" />

      {/* Sky Caption */}
      <section className="flex flex-col gap-2">
        <label
          htmlFor="drone-caption-input"
          className="flex items-center justify-between text-xs font-medium text-slate-300"
        >
          <span>Sky Caption Text</span>
          {config.captionText && (
            <button
              type="button"
              onClick={() => onConfigChange({ captionText: "" })}
              className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Clear
            </button>
          )}
        </label>
        <div className="relative">
          <Sparkles className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="drone-caption-input"
            type="text"
            maxLength={32}
            value={config.captionText}
            onChange={(e) => onConfigChange({ captionText: e.target.value })}
            placeholder="Optional drone text under portrait"
            className="w-full rounded-lg bg-slate-900/80 border border-white/10 pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
          />
        </div>
      </section>

      <div className="h-px bg-white/10" />

      {/* Formation Parameters */}
      <section className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="drone-count-range" className="text-slate-300 font-medium">
              Target Swarm Size
            </label>
            <span className="font-mono tabular-nums text-amber-300">
              {config.targetDrones.toLocaleString()} drones
            </span>
          </div>
          <input
            id="drone-count-range"
            type="range"
            min={2000}
            max={9000}
            step={500}
            value={config.targetDrones}
            onChange={(e) => onConfigChange({ targetDrones: Number(e.target.value) })}
            className="w-full cursor-pointer"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="dark-cut-range" className="text-slate-300 font-medium">
              Shadow Cutoff
            </label>
            <span className="font-mono tabular-nums text-amber-300">
              {config.darkCut}%
            </span>
          </div>
          <input
            id="dark-cut-range"
            type="range"
            min={0}
            max={55}
            step={2}
            value={config.darkCut}
            onChange={(e) => onConfigChange({ darkCut: Number(e.target.value) })}
            className="w-full cursor-pointer"
          />
        </div>

        {/* Drone Color Mode */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-300">Portrait Palette</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-900/90 border border-white/10">
            {(["warm", "photo", "white"] as ColorMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onConfigChange({ colorMode: mode })}
                className={`py-1.5 px-2 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap cursor-pointer ${
                  config.colorMode === mode
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* Aspect Ratio */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-300">Sky Aspect Ratio</span>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-900/90 border border-white/10">
            {(["16:9", "4:3", "1:1", "9:16"] as AspectPreset[]).map((aspect) => (
              <button
                key={aspect}
                type="button"
                onClick={() => onConfigChange({ aspect })}
                className={`py-1.5 px-2 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  config.aspect === aspect
                    ? "bg-slate-700 text-white"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {aspect}
              </button>
            ))}
          </div>
        </div>

        {/* Background Isolation & Invert */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() =>
              onConfigChange({ bgMode: config.bgMode === "auto" ? "keep" : "auto" })
            }
            className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              config.bgMode === "auto"
                ? "bg-slate-800 border-amber-400/40 text-amber-200"
                : "bg-slate-900/60 border-white/10 text-slate-400 hover:text-slate-200"
            }`}
          >
            BG Cutout: {config.bgMode === "auto" ? "Auto" : "Off"}
          </button>

          <button
            type="button"
            onClick={() => onConfigChange({ invert: !config.invert })}
            className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              config.invert
                ? "bg-slate-800 border-amber-400/40 text-amber-200"
                : "bg-slate-900/60 border-white/10 text-slate-400 hover:text-slate-200"
            }`}
          >
            Invert Tone: {config.invert ? "On" : "Off"}
          </button>
        </div>

        <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer select-none pt-1">
          <span>Auto-loop after 36 seconds</span>
          <input
            type="checkbox"
            checked={config.loop}
            onChange={(e) => onConfigChange({ loop: e.target.checked })}
            className="w-4 h-4 rounded accent-amber-400"
          />
        </label>
      </section>

      <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">
          Space Pause · R Restart · F Fullscreen · S Snap
        </span>
        <button
          type="button"
          onClick={onResetDefaults}
          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>
    </div>
  );
}
