import React, { useState } from 'react';
import { PlanDraft } from './types';
import { PhotoAdjustments, ProductTier } from '../../../types';
import { checkImageSafety } from '../../../services/nsfwSafety';
import { HorizontalScroll } from '../../common/HorizontalScroll';
import {
  Image,
  Maximize2,
  Square,
  Smartphone,
  Monitor,
  Circle,
  LayoutTemplate,
  Lightbulb,
  Search,
  RotateCcw,
  FlipHorizontal2,
  FlipVertical2,
  Sliders,
  Link2,
  Undo2,
  X,
  Crosshair,
} from 'lucide-react';

interface PhotoCropTabProps {
  currentDraft: PlanDraft;
  updateDraft: (updates: Partial<PlanDraft>) => void;
  updatePhotoAdjustments: (updates: Partial<PhotoAdjustments>) => void;
  tier: ProductTier;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

type ToolSubTab = 'crop' | 'zoom' | 'rotate' | 'flip' | 'skew';

export const PhotoCropTab: React.FC<PhotoCropTabProps> = ({
  currentDraft,
  updateDraft,
  updatePhotoAdjustments,
  tier: _tier,
  onFileUpload,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ToolSubTab>('crop');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const adj = currentDraft.photoAdjustments || {};

  const DEFAULT_PHOTO_URL =
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80';

  const isGif = Boolean(
    currentDraft.imageUrl && (
      currentDraft.imageUrl.toLowerCase().includes('.gif') ||
      currentDraft.imageUrl.startsWith('data:image/gif') ||
      currentDraft.imageUrl.includes('image/gif') ||
      currentDraft.imageUrl.includes('giphy.com') ||
      currentDraft.imageUrl.includes('tenor.com') ||
      currentDraft.imageUrl.includes('animated')
    )
  );

  const currentFit = currentDraft.imageFit || 'cover';
  const currentRatio = adj.aspectRatio || 'free';

  const handleResetTransforms = () => {
    updateDraft({
      photoZoom: 1,
      photoOffsetX: 0,
      photoOffsetY: 0,
      imageFit: 'cover',
    });
    updatePhotoAdjustments({
      flipH: false,
      flipV: false,
      rotationAngle: 0,
      aspectRatio: 'free',
      perspectiveSkewX: 0,
      perspectiveSkewY: 0,
    });
  };

  const handleCenterPhoto = () => {
    updateDraft({
      photoOffsetX: 0,
      photoOffsetY: 0,
    });
  };

  const handleRotate = (delta: number) => {
    const cur = adj.rotationAngle || 0;
    const next = (cur + delta) % 360;
    updatePhotoAdjustments({ rotationAngle: next });
  };

  const [urlError, setUrlError] = useState<string | null>(null);

  const handleApplyUrl = async () => {
    if (!customUrl.trim()) return;
    setUrlError(null);
    try {
      const safety = await checkImageSafety(customUrl.trim());
      if (!safety.safe) {
        setUrlError(safety.reason || 'This image could not be loaded because it appears to contain sensitive or adult content. Please try another URL.');
        return;
      }
    } catch (e) {
      console.warn('URL safety notice:', e);
    }
    updateDraft({
      imageUrl: customUrl.trim(),
      photoZoom: 1,
      photoOffsetX: 0,
      photoOffsetY: 0,
    });
    setShowUrlInput(false);
    setCustomUrl('');
  };

  return (
    <div className="p-4 rounded-2xl bg-gradient-to-b from-[#141724] to-[#0E101A] border border-white/10 space-y-4 shadow-xl">
      {/* 1. Photo Action Bar & Status */}
      <div className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-9 h-9 rounded-lg overflow-hidden bg-black/60 border border-white/20 shrink-0">
              {currentDraft.imageUrl ? (
                <img
                  src={currentDraft.imageUrl}
                  alt="Current"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="w-full h-full flex items-center justify-center text-sm">📸</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-white whitespace-nowrap">
                  {currentDraft.imageUrl ? 'Photo Artwork' : currentDraft.audioDraft ? 'Audio-Only Pop' : 'No Photo'}
                </span>
                {isGif && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[9px] font-bold whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    GIF
                  </span>
                )}
              </div>
              <span className="text-[10px] text-slate-400 block truncate">
                {currentDraft.imageUrl
                  ? isGif
                    ? 'Animated GIF loaded'
                    : 'Custom photo'
                  : currentDraft.audioDraft
                  ? 'Pop has audio memory'
                  : 'Photo is optional'}
              </span>
            </div>
          </div>

          <label className="h-8 px-3 rounded-xl bg-gradient-to-r from-[#FF2E93] to-[#E6007A] hover:opacity-90 active:scale-95 text-white text-xs font-bold cursor-pointer transition-all shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <span>{currentDraft.imageUrl ? 'Change Photo' : 'Upload Photo'}</span>
            <input type="file" accept="image/*,.gif,.heic,.heif,.png,.jpg,.jpeg,.webp" onChange={onFileUpload} className="hidden" />
          </label>
        </div>

        {/* Secondary Action Row: URL, Default, Remove (Always neatly organized without overlapping) */}
        <div className="flex items-center gap-1.5 pt-1.5 border-t border-white/5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setShowUrlInput(!showUrlInput)}
            className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0 ${
              showUrlInput
                ? 'border-pink-500 bg-pink-500/20 text-white'
                : 'border-white/10 bg-white/5 hover:bg-white/10 text-slate-300'
            }`}
            title="Paste direct image or GIF URL"
          >
            <Link2 size={12} strokeWidth={2} />
            <span>URL</span>
          </button>
          {/* Reset Crop: restore full uncropped original */}
          {currentDraft.imageUrl && (
            (currentDraft.photoZoom ?? 1) !== 1 ||
            (currentDraft.photoOffsetX ?? 0) !== 0 ||
            (currentDraft.photoOffsetY ?? 0) !== 0
          ) && (
            <button
              type="button"
              onClick={() => updateDraft({ photoZoom: 1, photoOffsetX: 0, photoOffsetY: 0 })}
              className="h-7 px-2.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-[11px] font-semibold text-cyan-300 transition-colors whitespace-nowrap cursor-pointer shrink-0 flex items-center gap-1"
              title="Remove crop — restore the full original image"
            >
              <Undo2 size={12} strokeWidth={2} />
              <span>Restore Original</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => updateDraft({ imageUrl: DEFAULT_PHOTO_URL, photoZoom: 1, photoOffsetX: 0, photoOffsetY: 0 })}
            className="h-7 px-2.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-slate-300 transition-colors whitespace-nowrap cursor-pointer shrink-0"
          >
            Default
          </button>
          {currentDraft.imageUrl && (
            <button
              type="button"
              onClick={() => updateDraft({ imageUrl: undefined, photoZoom: 1, photoOffsetX: 0, photoOffsetY: 0 })}
              className="h-7 px-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-semibold text-rose-300 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1 shrink-0"
              title="Remove photo (allow Audio-Only or Text Pop)"
            >
              <X size={12} strokeWidth={2.5} />
              <span>Remove</span>
            </button>
          )}
        </div>

        {/* Optional URL Paste Field */}
        {showUrlInput && (
          <div className="pt-2 border-t border-white/10 space-y-2 animate-fade-in">
            <div className="flex gap-2">
              <input
                type="url"
                placeholder="Paste direct Image or GIF URL (https://...)"
                value={customUrl}
                onChange={(e) => {
                  setCustomUrl(e.target.value);
                  if (urlError) setUrlError(null);
                }}
                className="flex-1 bg-black/60 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#FF2E93]"
              />
              <button
                type="button"
                onClick={handleApplyUrl}
                className="px-3 py-1.5 bg-[#FF2E93] hover:bg-[#E6007A] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                Apply
              </button>
            </div>
            {urlError && (
              <div className="text-[11px] font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2.5 py-1.5 rounded-lg">
                ⚠️ {urlError}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Notice when no photo is attached */}
      {!currentDraft.imageUrl && (
        <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-2 text-xs text-purple-200">
            <span className="text-base">{currentDraft.audioDraft ? '🎙️' : '✨'}</span>
            <span>
              {currentDraft.audioDraft
                ? 'Audio-Only Pop mode active. No images required!'
                : 'No photo attached. You can create an audio pop, or add a photo anytime.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => updateDraft({ imageUrl: DEFAULT_PHOTO_URL, photoZoom: 1, photoOffsetX: 0, photoOffsetY: 0 })}
            className="px-2.5 py-1 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 text-pink-300 border border-pink-500/30 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors"
          >
            + Add Photo
          </button>
        </div>
      )}

      {/* 2. Active Tool Stage */}
      <div className="p-4 rounded-xl bg-black/50 border border-white/10 min-h-[145px] flex flex-col justify-center">
        {/* SUBTAB 1: CROP & ASPECT RATIO */}
        {activeSubTab === 'crop' && (
          <div className="space-y-3.5">
            {/* Fit mode selector */}
            <div>
              <div className="flex justify-between items-center text-xs text-slate-300 mb-1.5">
                <span className="font-bold flex items-center gap-1.5">
                  <Sliders size={13} strokeWidth={2} />
                  <span>Image Crop & Fit Mode</span>
                </span>
                <span className="text-[10px] text-pink-400 font-medium">
                  {currentFit === 'cover' ? 'Crop to Fill' : 'Full Image Visible'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updateDraft({ imageFit: 'cover' })}
                  className={`py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    currentFit === 'cover'
                      ? 'border-[#FF2E93] bg-[#FF2E93]/20 text-white shadow-sm'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Image size={13} strokeWidth={2} />
                  <span>Cover (Crop to Fill)</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateDraft({ imageFit: 'contain' })}
                  className={`py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    currentFit === 'contain'
                      ? 'border-[#FF2E93] bg-[#FF2E93]/20 text-white shadow-sm'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Maximize2 size={13} strokeWidth={2} />
                  <span>Contain (Fit Uncropped)</span>
                </button>
              </div>
            </div>

            {/* Aspect Ratio Presets */}
            <div>
              <span className="text-[11px] font-bold text-slate-400 block mb-1.5">Crop Frame Shape</span>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {[
                  { id: 'free', label: 'Default', Icon: LayoutTemplate },
                  { id: 'full', label: 'Full Frame', Icon: Maximize2 },
                  { id: '1:1', label: '1:1 Square', Icon: Square },
                  { id: '4:5', label: '4:5 Portrait', Icon: Smartphone },
                  { id: '16:9', label: '16:9 Cinema', Icon: Monitor },
                  { id: 'circle', label: 'Circle', Icon: Circle },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updatePhotoAdjustments({ aspectRatio: preset.id as any })}
                    className={`h-9 px-3 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer shrink-0 active:scale-95 ${
                      currentRatio === preset.id
                        ? 'border-[#FF2E93] bg-[#FF2E93]/20 text-white shadow-sm shadow-pink-500/10'
                        : 'border-white/10 bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <preset.Icon size={14} strokeWidth={1.75} className={currentRatio === preset.id ? 'text-[#FF2E93]' : 'text-slate-400'} />
                    <span className="whitespace-nowrap">{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Drag Hint */}
            <div className="flex items-center gap-2 p-2 rounded-lg bg-pink-500/10 border border-pink-500/20 text-[11px] text-pink-300">
              <Lightbulb size={14} strokeWidth={1.75} className="shrink-0" />
              <span>
                <strong>Tip:</strong> Drag directly on the photo to pan & position it! Pinch with 2 fingers to zoom.
              </span>
            </div>
          </div>
        )}

        {/* SUBTAB 2: ZOOM & PAN */}
        {activeSubTab === 'zoom' && (
          <div className="space-y-3">
            <div className="flex justify-between items-center text-xs text-slate-200">
              <span className="font-bold flex items-center gap-1.5">
                <Search size={13} strokeWidth={2} />
                <span>Zoom Scale</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateDraft({
                      photoZoom: Math.max(0.5, Number(((currentDraft.photoZoom ?? 1) - 0.1).toFixed(2))),
                    })
                  }
                  className="w-5 h-5 rounded bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center text-xs"
                >
                  -
                </button>
                <span className="font-mono text-[#FF2E93] font-bold w-12 text-center">
                  {Math.round((currentDraft.photoZoom ?? 1) * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateDraft({
                      photoZoom: Math.min(3.5, Number(((currentDraft.photoZoom ?? 1) + 0.1).toFixed(2))),
                    })
                  }
                  className="w-5 h-5 rounded bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center text-xs"
                >
                  +
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0.5}
              max={3.0}
              step={0.05}
              value={currentDraft.photoZoom ?? 1}
              onChange={(e) => updateDraft({ photoZoom: Number(e.target.value) })}
              className="w-full accent-[#FF2E93]"
            />

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Pan X</span>
                  <span className="font-mono text-white">{currentDraft.photoOffsetX ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={-120}
                  max={120}
                  value={currentDraft.photoOffsetX ?? 0}
                  onChange={(e) => updateDraft({ photoOffsetX: Number(e.target.value) })}
                  className="w-full accent-pink-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Pan Y</span>
                  <span className="font-mono text-white">{currentDraft.photoOffsetY ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={-120}
                  max={120}
                  value={currentDraft.photoOffsetY ?? 0}
                  onChange={(e) => updateDraft({ photoOffsetY: Number(e.target.value) })}
                  className="w-full accent-pink-500"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleCenterPhoto}
                className="px-3 py-1 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-pink-300 font-bold flex items-center gap-1.5 transition-colors"
              >
                <Crosshair size={13} strokeWidth={2} />
                <span>Center Photo</span>
              </button>
            </div>
          </div>
        )}

        {/* SUBTAB 3: ROTATE */}
        {activeSubTab === 'rotate' && (
          <div className="space-y-3">
            <div className="flex justify-between items-center text-xs text-slate-200">
              <span className="font-bold flex items-center gap-1.5">
                <RotateCcw size={13} strokeWidth={2} />
                <span>Rotation Angle</span>
              </span>
              <span className="font-mono text-pink-400 font-bold">{adj.rotationAngle || 0}°</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleRotate(-90)}
                className="flex-1 py-1.5 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors"
              >
                ↺ -90°
              </button>
              <button
                type="button"
                onClick={() => handleRotate(90)}
                className="flex-1 py-1.5 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors"
              >
                ↻ +90°
              </button>
              <button
                type="button"
                onClick={() => updatePhotoAdjustments({ rotationAngle: 0 })}
                className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white text-xs font-bold"
              >
                Reset
              </button>
            </div>

            <input
              type="range"
              min={-180}
              max={180}
              value={adj.rotationAngle || 0}
              onChange={(e) => updatePhotoAdjustments({ rotationAngle: Number(e.target.value) })}
              className="w-full accent-[#FF2E93]"
            />
          </div>
        )}

        {/* SUBTAB 4: FLIP */}
        {activeSubTab === 'flip' && (
          <div className="space-y-3">
            <span className="text-xs font-bold text-slate-200 block">Orientation Flip</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => updatePhotoAdjustments({ flipH: !adj.flipH })}
                className={`py-3 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                  adj.flipH
                    ? 'border-[#FF2E93] bg-[#FF2E93]/20 text-white shadow-md'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <FlipHorizontal2 size={16} strokeWidth={2} />
                <span>Flip Horizontal</span>
              </button>
              <button
                type="button"
                onClick={() => updatePhotoAdjustments({ flipV: !adj.flipV })}
                className={`py-3 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                  adj.flipV
                    ? 'border-[#FF2E93] bg-[#FF2E93]/20 text-white shadow-md'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <FlipVertical2 size={16} strokeWidth={2} />
                <span>Flip Vertical</span>
              </button>
            </div>
          </div>
        )}

        {/* SUBTAB 5: SKEW / PERSPECTIVE */}
        {activeSubTab === 'skew' && (
          <div className="space-y-3">
            <span className="text-xs font-bold text-slate-200 block">Perspective Skew</span>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Skew X</span>
                  <span className="font-mono text-cyan-400">{adj.perspectiveSkewX || 0}°</span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  value={adj.perspectiveSkewX || 0}
                  onChange={(e) => updatePhotoAdjustments({ perspectiveSkewX: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Skew Y</span>
                  <span className="font-mono text-cyan-400">{adj.perspectiveSkewY || 0}°</span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  value={adj.perspectiveSkewY || 0}
                  onChange={(e) => updatePhotoAdjustments({ perspectiveSkewY: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. Sub-Tool Navigation Strip */}
      <HorizontalScroll className="gap-2 p-1.5 rounded-xl bg-black/40 border border-white/10">
        {[
          { id: 'crop', label: 'Crop & Frame', Icon: LayoutTemplate },
          { id: 'zoom', label: 'Zoom & Pan', Icon: Search },
          { id: 'rotate', label: 'Rotate', Icon: RotateCcw },
          { id: 'flip', label: 'Flip', Icon: FlipHorizontal2 },
          { id: 'skew', label: 'Perspective', Icon: Sliders },
        ].map((tool) => (
          <button
            key={tool.id}
            type="button"
            onClick={() => setActiveSubTab(tool.id as ToolSubTab)}
            className={`flex-1 min-w-[75px] py-2 px-2 rounded-xl text-[11px] font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
              activeSubTab === tool.id
                ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <tool.Icon size={15} strokeWidth={1.75} />
            <span className="truncate">{tool.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={handleResetTransforms}
          className="py-2 px-2.5 rounded-xl text-[11px] font-bold text-slate-400 hover:text-pink-300 flex flex-col items-center justify-center gap-1 shrink-0 cursor-pointer"
          title="Reset transforms"
        >
          <RotateCcw size={15} strokeWidth={1.75} />
          <span>Reset</span>
        </button>
      </HorizontalScroll>
    </div>
  );
};
