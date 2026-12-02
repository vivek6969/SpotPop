import React, { useRef, useEffect, useLayoutEffect, useState, useCallback, useMemo } from 'react';
import { Spot } from '../../types';
import { SpotCard } from './SpotCard';
import { api } from '../../services/api';
import { getCleanFontFamily, getPhotoFilterStyle } from '../../utils/photoFilters';
import { AppIcon } from '../common/AppIcon';
import { renderShapeLayerSvg } from '../../utils/shapeSvg';

const CELL_SIZE = 500;
const CHUNK_SIZE = 1500;
const MAX_CLIENT_CACHE = 50000;
const ZOOM_LOD_THRESHOLD = 0.20; // Below 0.20: 2D canvas overview for 120 FPS
const MAX_FULL_DOM_CARDS = 80;   // Upper bound of heavy interactive SpotCard DOM nodes
const REACT_SYNC_INTERVAL_MS = 55; // Background culling sync while 120Hz GPU transform runs
const ZOOM_IDLE_MS = 280; // Restore native rasterization after zoom gesture settles
const INITIAL_MOUNT_BATCH = 140;
const PER_FRAME_MOUNT_BATCH = 90;

interface FastSpotCardProps {
  spot: Spot;
  isHighZoom?: boolean;
}

const FastSpotCard: React.FC<FastSpotCardProps> = React.memo(({ spot, isHighZoom = false }) => {
  const { content } = spot;
  const isHeroCard = spot.id === 'sp_spotpop_hero' || Boolean(spot.isPermanentCenter);
  const isTransparentCutout = spot.shape === 'transparent' || spot.background === 'transparent';
  const isPolaroid = spot.shape === 'polaroid';
  const isFullBleed = spot.shape === 'frameless' || spot.shape === 'poster' || content?.photoAdjustments?.aspectRatio === 'full' || isHeroCard;
  const hasImage = Boolean(content?.imageUrl);
  const isAudio = Boolean(content?.audio);

  const highResUrl = content?.imageUrl?.includes('/uploads/images/') && content.imageUrl.endsWith('/preview.webp')
    ? content.imageUrl.replace('/preview.webp', '/highres.webp')
    : content?.imageUrl;
  const activeImageUrl = (isHighZoom && highResUrl) ? highResUrl : content?.imageUrl;

  return (
    <div
      className={`w-full h-full rounded-xs overflow-hidden relative select-none flex flex-col justify-between pointer-events-none ${isTransparentCutout ? '' : 'shadow-md p-2'}`}
      style={{
        background: isTransparentCutout ? 'transparent' : (spot.background || (isPolaroid && !isFullBleed ? '#FFFFFF' : '#1E293B')),
        border: isTransparentCutout ? 'none' : (spot.borderColor ? `2px solid ${spot.borderColor}` : '1px solid rgba(255,255,255,0.15)'),
        transform: spot.rotation ? `rotate(${spot.rotation}deg)` : undefined,
      }}
    >
      {/* Tape style (avoid expensive backdrop-blur on hundreds of distant preview cards) */}
      {!isTransparentCutout && content?.frameStyle === 'tape' && (
        <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-16 h-6.5 bg-[#F5F5DC]/90 border-y border-white/40 shadow-sm rotate-[-2deg] z-40 pointer-events-none" />
      )}

      {hasImage && activeImageUrl ? (
        isFullBleed ? (
          <div className="absolute inset-0 overflow-hidden">
            <img
              src={activeImageUrl}
              srcSet={isHighZoom && highResUrl && highResUrl !== content.imageUrl ? `${content.imageUrl} 1x, ${highResUrl} 2x` : undefined}
              alt={content.headline || spot.creatorName}
              decoding="async"
              className={`w-full h-full pointer-events-none select-none ${isTransparentCutout ? 'object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.6)]' : 'object-cover'}`}
              style={isHighZoom ? { imageRendering: '-webkit-optimize-contrast' as any } : undefined}
              draggable={false}
            />
            {!isHeroCard && (
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent pointer-events-none" />
            )}
          </div>
        ) : (
          <div className="w-full h-[64%] rounded-xs overflow-hidden bg-black/30 shrink-0">
            <img
              src={activeImageUrl}
              srcSet={isHighZoom && highResUrl && highResUrl !== content.imageUrl ? `${content.imageUrl} 1x, ${highResUrl} 2x` : undefined}
              alt={content.headline || spot.creatorName}
              decoding="async"
              className="w-full h-full object-cover pointer-events-none select-none"
              style={isHighZoom ? { imageRendering: '-webkit-optimize-contrast' as any } : undefined}
              draggable={false}
            />
          </div>
        )
      ) : isAudio ? (
        <div className="w-full h-[64%] rounded-xs overflow-hidden bg-gradient-to-tr from-[#FF2E93]/20 to-purple-900/40 border border-pink-500/30 flex items-center justify-center shrink-0">
          <span className="text-xl">🎵</span>
        </div>
      ) : content?.drawingData ? (
        <div className="w-full h-[64%] rounded-xs overflow-hidden bg-white shrink-0">
          <img
            src={content.drawingData}
            alt="Drawing"
            decoding="async"
            className="w-full h-full object-contain pointer-events-none select-none"
            draggable={false}
          />
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Custom Layers */}
      {content?.layers && content.layers.length > 0 && (
        <div className="absolute inset-0 pointer-events-none z-15 overflow-hidden">
          {content.layers.map((layer) => {
            if (layer.visible === false) return null;
            const imgSrc = layer.content || layer.imageUrl;
            const textContent = layer.content || layer.text || '';
            return (
              <div
                key={layer.id}
                className="absolute select-none pointer-events-none"
                style={{
                  left: layer.x,
                  top: layer.y,
                  width: layer.width,
                  height: layer.height,
                  transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
                  mixBlendMode: layer.blendMode || 'normal',
                  opacity: layer.opacity ?? 1,
                }}
              >
                {layer.type === 'image' && imgSrc && (
                  <img
                    src={imgSrc}
                    alt={layer.name || 'Layer'}
                    decoding="async"
                    className={`w-full h-full object-cover ${layer.clippingMask ? 'rounded-full' : 'rounded-xs'}`}
                    draggable={false}
                  />
                )}
                {layer.type === 'shape' && renderShapeLayerSvg(layer)}
                {layer.type === 'text' && (
                  <div
                    className="w-full h-full flex items-center justify-center font-bold text-center break-words overflow-hidden"
                    style={{
                      fontFamily: getCleanFontFamily(layer.fontFamily),
                      fontSize: layer.fontSize || 20,
                      color: layer.textColor || '#FFFFFF',
                      lineHeight: layer.lineHeight || 1.1,
                      WebkitTextStroke: layer.outlineWidth && layer.outlineWidth > 0
                        ? `${Math.max(0.5, layer.outlineWidth * 0.4)}px ${layer.outlineColor || '#FF2E93'}`
                        : layer.textStroke || undefined,
                      textShadow: layer.shadowBlur
                        ? `${layer.shadowOffsetX || 0}px ${layer.shadowOffsetY || 0}px ${layer.shadowBlur}px ${layer.shadowColor || 'rgba(0,0,0,0.8)'}`
                        : layer.textGlow
                          ? `0 0 10px ${typeof layer.textGlow === 'string' ? layer.textGlow : (layer.textColor || '#FF2E93')}`
                          : '0 1px 4px rgba(0,0,0,0.65)',
                    }}
                  >
                    {textContent}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Stickers */}
      {content?.stickers && content.stickers.length > 0 && (
        <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
          {content.stickers.map((stk) => (
            <div
              key={stk.id}
              className="absolute select-none pointer-events-none"
              style={{
                left: stk.x,
                top: stk.y,
                fontSize: `${stk.size || 24}px`,
                transform: stk.rotation ? `rotate(${stk.rotation}deg)` : undefined,
                opacity: stk.opacity ?? 1,
              }}
            >
              {stk.emojiOrIcon}
            </div>
          ))}
        </div>
      )}

      {/* Card Headline & Signature */}
      {!isHeroCard && (
        <div
          className={`min-w-0 z-20 ${content?.headlineX !== undefined && content?.headlineY !== undefined ? 'absolute' : 'mt-auto relative'}`}
          style={content?.headlineX !== undefined && content?.headlineY !== undefined ? { left: content.headlineX, top: content.headlineY } : undefined}
        >
          {content?.headline && (
            <p
              className="font-bold text-[11px] leading-tight truncate"
              style={{
                color: content.textColor || (isPolaroid && !isFullBleed ? '#0F172A' : '#FFFFFF'),
                fontFamily: getCleanFontFamily(content.fontFamily),
              }}
            >
              {content.headline}
            </p>
          )}
          <p
            className="text-[8px] font-semibold opacity-75 truncate mt-0.5"
            style={{ color: content?.textColor || (isPolaroid && !isFullBleed ? '#475569' : '#94A3B8') }}
          >
            @{spot.creatorName}
          </p>
        </div>
      )}

      {/* Friends-Only Locked State Overlay */}
      {spot.isLocked && !isHeroCard && (
        <div className="absolute inset-0 z-30 rounded-[inherit] bg-black/80 flex flex-col items-center justify-center p-2 text-center pointer-events-none select-none">
          <span className="text-base mb-0.5">🔒</span>
          <span className="text-[9px] font-bold text-white tracking-wide">Friends Only</span>
        </div>
      )}
    </div>
  );
});

interface CanvasSpotItemProps {
  spot: Spot;
  isSelected: boolean;
  isHighlighted: boolean;
  isFullCard: boolean;
  isHighZoom: boolean;
  onSelectSpot: (spot: Spot) => void;
  hasMovedSignificantlyRef: React.MutableRefObject<boolean>;
}

const CanvasSpotItem: React.FC<CanvasSpotItemProps> = React.memo(({
  spot,
  isSelected,
  isHighlighted,
  isFullCard,
  isHighZoom,
  onSelectSpot,
  hasMovedSignificantlyRef,
}) => {
  const isHero = spot.id === 'sp_spotpop_hero' || Boolean(spot.isPermanentCenter);
  const spotW = isHero ? (spot.width || 480) : Math.min(spot.width || 170, 170);
  const spotH = isHero ? (spot.height || 316) : Math.min(spot.height || (spot.tier === 'big_pop' ? 210 : 170), spot.tier === 'big_pop' ? 210 : 170);

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        if (!hasMovedSignificantlyRef.current) {
          onSelectSpot(spot);
        }
      }}
      className={`canvas-spot-item absolute cursor-pointer hover:z-30 hover:scale-[1.04] ${isHighlighted
          ? 'z-50 ring-4 ring-[#FF2E93] ring-offset-4 ring-offset-[#090A0F] scale-110 shadow-[0_0_40px_rgba(255,46,147,0.85)] animate-pulse'
          : isSelected
            ? 'z-40 ring-4 ring-[#FF2E93] ring-offset-2 ring-offset-black scale-105 shadow-2xl'
            : isHero
              ? 'z-35'
              : 'z-10'
        }`}
      style={{
        left: spot.x - spotW / 2,
        top: spot.y - spotH / 2,
        width: spotW,
        height: spotH,
        contain: 'layout style',
      }}
    >
      {!isFullCard ? (
        <FastSpotCard spot={spot} isHighZoom={isHighZoom} />
      ) : (
        <SpotCard
          tier={spot.tier}
          shape={spot.shape}
          background={spot.background}
          borderColor={spot.borderColor}
          content={spot.content}
          creatorName={spot.creatorName}
          rotation={spot.rotation}
          width={spotW}
          height={spotH}
          isLocked={spot.isLocked && !isHero}
          canvasZoom={isHighZoom ? 2 : 1}
        />
      )}
    </div>
  );
});

interface SpotCanvasProps {
  spots: Spot[];
  selectedSpotId?: string | null;
  highlightedSpotId?: string | null;
  onSelectSpot: (spot: Spot) => void;
  showMinimap: boolean;
  onToggleMinimap: () => void;
  targetFocus?: { x: number; y: number; zoom?: number; timestamp: number } | null;
  onOpenHelpReport?: () => void;
}

export const SpotCanvas: React.FC<SpotCanvasProps> = ({
  spots,
  selectedSpotId,
  highlightedSpotId,
  onSelectSpot,
  showMinimap,
  onToggleMinimap,
  targetFocus,
  onOpenHelpReport,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Preload official centerpiece artwork for overview canvas rasterization
  const heroImgRef = useRef<HTMLImageElement | null>(null);
  const [heroImgReady, setHeroImgReady] = useState(false);
  useEffect(() => {
    const img = new Image();
    img.src = '/assets/spotpop-centerpiece.png';
    img.onload = () => {
      heroImgRef.current = img;
      setHeroImgReady(true);
    };
  }, []);

  // Camera state: React state drives DOM culling/LOD, while cameraRef drives 120 FPS GPU transforms
  const [camera, setCamera] = useState<{ x: number; y: number; zoom: number }>({
    x: 0,
    y: 0,
    zoom: 0.85,
  });
  const cameraRef = useRef<{ x: number; y: number; zoom: number }>({ x: 0, y: 0, zoom: 0.85 });
  const targetZoomRef = useRef<number>(0.85);
  const wheelAnchorRef = useRef<{ clientX: number; clientY: number; centerZoom: boolean }>({
    clientX: 0,
    clientY: 0,
    centerZoom: false,
  });
  const worldRef = useRef<HTMLDivElement>(null);
  const overviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overviewBitmapRef = useRef<{
    canvas: HTMLCanvasElement;
    minX: number;
    minY: number;
    width: number;
    height: number;
  } | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapViewportRef = useRef<HTMLDivElement | null>(null);
  const minimapSurfaceRef = useRef<HTMLDivElement | null>(null);
  const isMinimapInteractingRef = useRef<boolean>(false);
  const lastMinimapDrawTimeRef = useRef<number>(0);

  const isDraggingRef = useRef(false);
  const isZoomingRef = useRef(false);
  const isAnimatingRef = useRef(false);
  const zoomIdleTimerRef = useRef<number | null>(null);
  const [mountLimit, setMountLimit] = useState<number>(INITIAL_MOUNT_BATCH);
  const prevVisibleIdsRef = useRef<Set<string>>(new Set());

  // Stable refs for RAF drawing callbacks without stale closures
  const spotsRef = useRef(spots);
  spotsRef.current = spots;
  const selectedSpotIdRef = useRef(selectedSpotId);
  selectedSpotIdRef.current = selectedSpotId;
  const highlightedSpotIdRef = useRef(highlightedSpotId);
  highlightedSpotIdRef.current = highlightedSpotId;
  const showMinimapRef = useRef(showMinimap);
  showMinimapRef.current = showMinimap;
  const onSelectSpotRef = useRef(onSelectSpot);
  onSelectSpotRef.current = onSelectSpot;
  const stableOnSelectSpot = useCallback((spot: Spot) => {
    onSelectSpotRef.current(spot);
  }, []);

  // Track container dimensions & rect via ResizeObserver to avoid layout thrash during wheel/pinch
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({ w: 1200, h: 800 });
  const containerRectRef = useRef<{ left: number; top: number; width: number; height: number }>({
    left: 0,
    top: 0,
    width: 1200,
    height: 800,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = rect.width || el.clientWidth || 1200;
      const h = rect.height || el.clientHeight || 800;
      containerRectRef.current = { left: rect.left, top: rect.top, width: w, height: h };
      setContainerSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    updateSize();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateSize);
      ro.observe(el);
    }
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  const containerW = containerSize.w;
  const containerH = containerSize.h;

  // Client-Side Spatial Index, Dynamic Chunk Loader & Memory Management
  const spotCacheRef = useRef<Map<string, Spot>>(new Map());
  const spatialGridRef = useRef<Map<string, Set<string>>>(new Map());
  const loadedChunksRef = useRef<Set<string>>(new Set());
  const inFlightChunksRef = useRef<Set<string>>(new Set());
  const abortControllerRef = useRef<AbortController | null>(null);
  const [cacheRevision, setCacheRevision] = useState(0);

  // Helper to index a single spot into the client-side spatial grid
  const indexSpot = useCallback((spot: Spot) => {
    if (!spot || !spot.id) return;
    spotCacheRef.current.set(spot.id, spot);

    const halfW = (spot.width || 170) / 2;
    const halfH = (spot.height || 170) / 2;
    const minCx = Math.floor((spot.x - halfW) / CELL_SIZE);
    const maxCx = Math.floor((spot.x + halfW) / CELL_SIZE);
    const minCy = Math.floor((spot.y - halfH) / CELL_SIZE);
    const maxCy = Math.floor((spot.y + halfH) / CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = `${cx}:${cy}`;
        let cell = spatialGridRef.current.get(key);
        if (!cell) {
          cell = new Set<string>();
          spatialGridRef.current.set(key, cell);
        }
        cell.add(spot.id);
      }
    }
  }, []);

  // Ingest initial or updated spots from parent props into spatial index
  useEffect(() => {
    if (spots && spots.length > 0) {
      for (const s of spots) {
        indexSpot(s);
      }
      setCacheRevision(r => r + 1);
    }
  }, [spots, indexSpot]);

  // Dynamic world bounding box calculated across all spots in memory
  const mapBounds = useMemo(() => {
    if (!spots || spots.length === 0) {
      return {
        minX: -4000,
        maxX: 4000,
        minY: -4000,
        maxY: 4000,
        width: 8000,
        height: 8000,
        centerX: 0,
        centerY: 0,
      };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }

    // Add 12% padding around outermost spots so they never touch the edge of the minimap
    const spanX = Math.max(2000, maxX - minX);
    const spanY = Math.max(2000, maxY - minY);
    const padX = spanX * 0.12;
    const padY = spanY * 0.12;

    const bMinX = minX - padX;
    const bMaxX = maxX + padX;
    const bMinY = minY - padY;
    const bMaxY = maxY + padY;

    return {
      minX: bMinX,
      maxX: bMaxX,
      minY: bMinY,
      maxY: bMaxY,
      width: bMaxX - bMinX,
      height: bMaxY - bMinY,
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
    };
  }, [spots]);

  const mapBoundsRef = useRef(mapBounds);
  mapBoundsRef.current = mapBounds;

  const heroSpot = useMemo(
    () => spots.find(s => s.id === 'sp_spotpop_hero') || null,
    [spots]
  );
  const heroSpotRef = useRef<Spot | null>(heroSpot);
  heroSpotRef.current = heroSpot;

  const computeMinimapBounds = useCallback((
    cam: { x: number; y: number; zoom: number },
    bounds: typeof mapBounds,
    cW: number,
    cH: number,
    mW: number,
    mH: number
  ) => {
    const aspect = Math.max(0.1, mW / mH);
    const worldW = bounds.width;
    const worldH = bounds.height;
    const fitWorldW = Math.max(worldW * 1.08, worldH * 1.08 * aspect);
    const fitWorldH = fitWorldW / aspect;

    if (worldW <= 0 || worldH <= 0) {
      return {
        viewMinX: bounds.centerX - fitWorldW / 2,
        viewMinY: bounds.centerY - fitWorldH / 2,
        viewWidth: fitWorldW,
        viewHeight: fitWorldH,
        isZoomed: false,
      };
    }

    const screenWorldW = cW / cam.zoom;
    const screenWorldH = cH / cam.zoom;
    const desiredW = Math.max(screenWorldW * 3.2, screenWorldH * 3.2 * aspect);
    const clampedW = Math.max(1400, Math.min(fitWorldW, desiredW));
    const clampedH = clampedW / aspect;
    const isZoomed = clampedW < fitWorldW * 0.95;

    return {
      viewMinX: cam.x - clampedW / 2,
      viewMinY: cam.y - clampedH / 2,
      viewWidth: clampedW,
      viewHeight: clampedH,
      isZoomed,
    };
  }, []);

  // Direct 2D Overview Canvas renderer (single GPU blit from pre-rendered world bitmap)
  const drawOverviewCanvas = useCallback((cam: { x: number; y: number; zoom: number }) => {
    const canvas = overviewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cW = containerRectRef.current.width || 1200;
    const cH = containerRectRef.current.height || 800;
    const targetW = Math.round(cW * dpr);
    const targetH = Math.round(cH * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cW, cH);

    const zoom = cam.zoom;
    const camX = cam.x;
    const camY = cam.y;
    const halfCW = cW / 2;
    const halfCH = cH / 2;
    const bitmap = overviewBitmapRef.current;

    if (bitmap) {
      const dx = (bitmap.minX - camX) * zoom + halfCW;
      const dy = (bitmap.minY - camY) * zoom + halfCH;
      const dw = bitmap.width * zoom;
      const dh = bitmap.height * zoom;
      ctx.drawImage(bitmap.canvas, dx, dy, dw, dh);
    } else {
      // Fallback before offscreen bitmap is ready
      const allSpots = spotsRef.current;
      for (let i = 0; i < allSpots.length; i++) {
        const s = allSpots[i];
        if (s.status === 'hidden') continue;
        const isHero = s.id === 'sp_spotpop_hero' || Boolean(s.isPermanentCenter);
        const spotW = isHero ? (s.width || 480) : (s.width || 170);
        const spotH = isHero ? (s.height || 316) : (s.height || (s.tier === 'big_pop' ? 210 : 170));
        const screenX = (s.x - camX) * zoom + halfCW;
        const screenY = (s.y - camY) * zoom + halfCH;
        const screenW = spotW * zoom;
        const screenH = spotH * zoom;
        if (screenX + screenW / 2 < -20 || screenX - screenW / 2 > cW + 20 || screenY + screenH / 2 < -20 || screenY - screenH / 2 > cH + 20) continue;
        ctx.fillStyle = isHero ? '#FF2E93' : (s.background || '#FFF475');
        ctx.fillRect(screenX - screenW / 2, screenY - screenH / 2, Math.max(1.8, screenW), Math.max(1.8, screenH));
      }
    }

    const selId = selectedSpotIdRef.current;
    const hlId = highlightedSpotIdRef.current;
    if (selId || hlId) {
      const allSpots = spotsRef.current;
      for (let i = 0; i < allSpots.length; i++) {
        const s = allSpots[i];
        if (s.id !== selId && s.id !== hlId) continue;
        const isHero = s.id === 'sp_spotpop_hero' || Boolean(s.isPermanentCenter);
        const spotW = isHero ? (s.width || 480) : (s.width || 170);
        const spotH = isHero ? (s.height || 316) : (s.height || (s.tier === 'big_pop' ? 210 : 170));
        const drawX = (s.x - camX) * zoom + halfCW - (spotW * zoom) / 2;
        const drawY = (s.y - camY) * zoom + halfCH - (spotH * zoom) / 2;
        ctx.strokeStyle = '#FF2E93';
        ctx.lineWidth = 3;
        ctx.strokeRect(drawX - 3, drawY - 3, spotW * zoom + 6, spotH * zoom + 6);
      }
    }
  }, []);

  // Pre-render offscreen world overview bitmap once whenever spots/bounds/hero load
  // so zooming & panning in overview mode (< 0.20) is a single 0.15ms GPU blit (120+ FPS)
  useEffect(() => {
    if (!spots || spots.length === 0) {
      overviewBitmapRef.current = null;
      return;
    }
    const MAX_DIM = 2400;
    const scale = Math.min(MAX_DIM / Math.max(1, mapBounds.width), MAX_DIM / Math.max(1, mapBounds.height));
    const bmpW = Math.max(1, Math.round(mapBounds.width * scale));
    const bmpH = Math.max(1, Math.round(mapBounds.height * scale));
    const bmp = document.createElement('canvas');
    bmp.width = bmpW;
    bmp.height = bmpH;
    const ctx = bmp.getContext('2d');
    if (!ctx) return;

    const heroImg = heroImgRef.current;
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      if (s.status === 'hidden') continue;
      const isHero = s.id === 'sp_spotpop_hero' || Boolean(s.isPermanentCenter);
      const spotW = isHero ? (s.width || 480) : (s.width || 170);
      const spotH = isHero ? (s.height || 316) : (s.height || (s.tier === 'big_pop' ? 210 : 170));

      const cx = (s.x - mapBounds.minX) * scale;
      const cy = (s.y - mapBounds.minY) * scale;
      const w = Math.max(2, spotW * scale);
      const h = Math.max(2, spotH * scale);

      if (isHero) {
        if (heroImg && heroImg.complete && heroImg.naturalWidth > 0) {
          ctx.drawImage(heroImg, cx - w / 2, cy - h / 2, w, h);
        } else {
          ctx.fillStyle = '#FF2E93';
          ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
        }
        continue;
      }

      if (s.rotation) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((s.rotation * Math.PI) / 180);
        ctx.fillStyle = s.background || '#FFF475';
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(-w / 2, -h / 2, w, h, Math.max(1, 3 * scale));
        } else {
          ctx.rect(-w / 2, -h / 2, w, h);
        }
        ctx.fill();
        ctx.strokeStyle = s.borderColor || (s.tier === 'big_pop' ? '#FF2E93' : 'rgba(255,255,255,0.14)');
        ctx.lineWidth = s.tier === 'big_pop' ? Math.max(0.8, 1.5 * scale) : 0.6;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = s.background || '#FFF475';
        ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
        ctx.strokeStyle = s.borderColor || (s.tier === 'big_pop' ? '#FF2E93' : 'rgba(255,255,255,0.14)');
        ctx.lineWidth = s.tier === 'big_pop' ? Math.max(0.8, 1.5 * scale) : 0.6;
        ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
      }
    }

    overviewBitmapRef.current = {
      canvas: bmp,
      minX: mapBounds.minX,
      minY: mapBounds.minY,
      width: mapBounds.width,
      height: mapBounds.height,
    };

    if (cameraRef.current.zoom < ZOOM_LOD_THRESHOLD) {
      drawOverviewCanvas(cameraRef.current);
    }
  }, [spots, mapBounds, heroImgReady, drawOverviewCanvas]);

  // Direct Minimap Canvas & Viewport Indicator updater
  const drawMinimap = useCallback((cam: { x: number; y: number; zoom: number }, forceDots = false) => {
    if (!showMinimapRef.current) return;
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;

    const cW = containerRectRef.current.width || 1200;
    const cH = containerRectRef.current.height || 800;
    const width = canvas.clientWidth || 240;
    const height = canvas.clientHeight || 150;
    const bounds = computeMinimapBounds(cam, mapBoundsRef.current, cW, cH, width, height);
    const { viewMinX, viewMinY, viewWidth, viewHeight, isZoomed } = bounds;
    if (viewWidth <= 0 || viewHeight <= 0) return;

    // Update live viewport indicator rectangle at 120 FPS
    if (minimapViewportRef.current) {
      const viewWorldW = cW / cam.zoom;
      const viewWorldH = cH / cam.zoom;
      const viewWorldLeft = cam.x - viewWorldW / 2;
      const viewWorldTop = cam.y - viewWorldH / 2;

      const vpLeftPercent = ((viewWorldLeft - viewMinX) / viewWidth) * 100;
      const vpTopPercent = ((viewWorldTop - viewMinY) / viewHeight) * 100;
      const vpWidthPercent = (viewWorldW / viewWidth) * 100;
      const vpHeightPercent = (viewWorldH / viewHeight) * 100;

      const renderW = Math.max(4, Math.min(100, vpWidthPercent));
      const renderH = Math.max(4, Math.min(100, vpHeightPercent));
      const renderLeft = Math.max(0, Math.min(100 - renderW, vpLeftPercent));
      const renderTop = Math.max(0, Math.min(100 - renderH, vpTopPercent));

      const vpStyle = minimapViewportRef.current.style;
      vpStyle.left = `${renderLeft}%`;
      vpStyle.top = `${renderTop}%`;
      vpStyle.width = `${renderW}%`;
      vpStyle.height = `${renderH}%`;
    }

    // Throttle minimap dot canvas redraws (~30Hz during fast zoom/pan) using fast fillRect dots
    const now = performance.now();
    if (!forceDots && now - lastMinimapDrawTimeRef.current < 32) return;
    lastMinimapDrawTimeRef.current = now;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0B0D14';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < width; x += 32) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = 0; y < height; y += 32) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    const zoomRatio = Math.max(0, Math.min(1, (cam.zoom - 0.1) / (2.0 - 0.1)));
    const dotScale = isZoomed ? 1 + zoomRatio * 1.6 : 1;
    const cullMargin = 60;
    const minX = viewMinX - cullMargin;
    const maxX = viewMinX + viewWidth + cullMargin;
    const minY = viewMinY - cullMargin;
    const maxY = viewMinY + viewHeight + cullMargin;

    const bigS = 4.4 * dotScale;
    const bigHalf = bigS / 2;
    const miniS = 3.2 * dotScale;
    const miniHalf = miniS / 2;
    const allSpots = spotsRef.current;

    ctx.fillStyle = '#FF2E93';
    for (let i = 0; i < allSpots.length; i++) {
      const s = allSpots[i];
      if (s.tier !== 'big_pop' || s.id === 'sp_spotpop_hero') continue;
      if (s.x < minX || s.x > maxX || s.y < minY || s.y > maxY) continue;
      const px = ((s.x - viewMinX) / viewWidth) * width;
      const py = ((s.y - viewMinY) / viewHeight) * height;
      ctx.fillRect(px - bigHalf, py - bigHalf, bigS, bigS);
    }

    ctx.fillStyle = '#FFD700';
    for (let i = 0; i < allSpots.length; i++) {
      const s = allSpots[i];
      if (s.tier === 'big_pop' || s.id === 'sp_spotpop_hero') continue;
      if (s.x < minX || s.x > maxX || s.y < minY || s.y > maxY) continue;
      const px = ((s.x - viewMinX) / viewWidth) * width;
      const py = ((s.y - viewMinY) / viewHeight) * height;
      ctx.fillRect(px - miniHalf, py - miniHalf, miniS, miniS);
    }

    const hero = heroSpotRef.current;
    if (hero && hero.x >= minX && hero.x <= maxX && hero.y >= minY && hero.y <= maxY) {
      const px = ((hero.x - viewMinX) / viewWidth) * width;
      const py = ((hero.y - viewMinY) / viewHeight) * height;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(px, py, 4.5 * dotScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FF2E93';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }, [computeMinimapBounds]);

  // Apply GPU transform directly to DOM without React state fights
  const applyVisualCamera = useCallback((cam: { x: number; y: number; zoom: number }, interacting: boolean) => {
    const world = worldRef.current;
    const isOverview = cam.zoom < ZOOM_LOD_THRESHOLD;

    if (world) {
      const isVisible = !(isOverview && !selectedSpotIdRef.current && !highlightedSpotIdRef.current);
      world.style.transform = `translate3d(${-cam.x * cam.zoom}px, ${-cam.y * cam.zoom}px, 0) scale(${cam.zoom})`;
      // Keep compositor layer promoted continuously while visible to avoid rasterization hitches on gesture start/stop
      world.style.willChange = isVisible ? 'transform' : 'auto';
      world.style.pointerEvents = interacting ? 'none' : 'auto';
      world.classList.toggle('canvas-interacting', interacting);
      world.style.visibility = isVisible ? 'visible' : 'hidden';
    }

    const ovCanvas = overviewCanvasRef.current;
    if (ovCanvas) {
      if (isOverview) {
        ovCanvas.style.display = 'block';
        drawOverviewCanvas(cam);
      } else if (ovCanvas.style.display === 'block') {
        // Keep overview backdrop drawing smoothly until React commits DOM cards in useLayoutEffect
        drawOverviewCanvas(cam);
      }
    }

    if (showMinimapRef.current) {
      drawMinimap(cam, !interacting);
    }
  }, [drawOverviewCanvas, drawMinimap]);

  // Dragging, Wheel & Smooth 120 FPS Interpolation Loop Refs
  const dragStartRef = useRef<{ clientX: number; clientY: number; cameraX: number; cameraY: number }>({
    clientX: 0,
    clientY: 0,
    cameraX: 0,
    cameraY: 0,
  });
  const hasMovedSignificantlyRef = useRef(false);
  const rafCameraRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const pendingSyncImmediateRef = useRef(false);
  const lastSyncedTimeRef = useRef(0);
  const lastSyncedZoomRef = useRef(0.85);
  const touchDistanceRef = useRef<number | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const commitReactCamera = useCallback((cam: { x: number; y: number; zoom: number }, force = false) => {
    const now = performance.now();
    const crossedThreshold = (cam.zoom < ZOOM_LOD_THRESHOLD) !== (lastSyncedZoomRef.current < ZOOM_LOD_THRESHOLD);
    const bothOverview = cam.zoom < ZOOM_LOD_THRESHOLD && lastSyncedZoomRef.current < ZOOM_LOD_THRESHOLD;

    if (!force) {
      if (bothOverview) return;
      if (!crossedThreshold && now - lastSyncedTimeRef.current < REACT_SYNC_INTERVAL_MS) return;
    }

    lastSyncedTimeRef.current = now;
    lastSyncedZoomRef.current = cam.zoom;
    setCamera({ x: cam.x, y: cam.y, zoom: cam.zoom });
  }, []);

  const markZoomingActive = useCallback(() => {
    isZoomingRef.current = true;
    if (zoomIdleTimerRef.current !== null) {
      window.clearTimeout(zoomIdleTimerRef.current);
    }
    zoomIdleTimerRef.current = window.setTimeout(() => {
      zoomIdleTimerRef.current = null;
      isZoomingRef.current = false;
      applyVisualCamera(cameraRef.current, isDraggingRef.current || isAnimatingRef.current);
      commitReactCamera(cameraRef.current, true);
    }, ZOOM_IDLE_MS);
  }, [applyVisualCamera, commitReactCamera]);

  const tickCameraFrame = useCallback((now: number) => {
    rafCameraRef.current = null;
    const prevTime = lastFrameTimeRef.current || now;
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    lastFrameTimeRef.current = now;

    // Smoothly interpolate zoom toward targetZoomRef at 120 FPS in log space while keeping cursor anchored
    const cur = cameraRef.current;
    const targetZoom = targetZoomRef.current;
    const zoomDiffRatio = Math.abs(targetZoom - cur.zoom) / Math.max(0.0001, cur.zoom);
    let keepLooping = false;

    if (zoomDiffRatio > 0.0015) {
      const alpha = 1 - Math.exp(-dt * 26);
      const nextZoom = Math.exp(Math.log(cur.zoom) + (Math.log(targetZoom) - Math.log(cur.zoom)) * alpha);
      if (wheelAnchorRef.current.centerZoom) {
        cameraRef.current = { ...cur, zoom: nextZoom };
      } else {
        const rect = containerRectRef.current;
        const mouseScreenX = wheelAnchorRef.current.clientX - rect.left - rect.width / 2;
        const mouseScreenY = wheelAnchorRef.current.clientY - rect.top - rect.height / 2;
        cameraRef.current = {
          x: cur.x + mouseScreenX * (1 / cur.zoom - 1 / nextZoom),
          y: cur.y + mouseScreenY * (1 / cur.zoom - 1 / nextZoom),
          zoom: nextZoom,
        };
      }
      keepLooping = true;
      markZoomingActive();
    } else if (targetZoom !== cur.zoom) {
      if (wheelAnchorRef.current.centerZoom) {
        cameraRef.current = { ...cur, zoom: targetZoom };
      } else {
        const rect = containerRectRef.current;
        const mouseScreenX = wheelAnchorRef.current.clientX - rect.left - rect.width / 2;
        const mouseScreenY = wheelAnchorRef.current.clientY - rect.top - rect.height / 2;
        cameraRef.current = {
          x: cur.x + mouseScreenX * (1 / cur.zoom - 1 / targetZoom),
          y: cur.y + mouseScreenY * (1 / cur.zoom - 1 / targetZoom),
          zoom: targetZoom,
        };
      }
    }

    const interacting = isDraggingRef.current || isZoomingRef.current || isAnimatingRef.current;
    applyVisualCamera(cameraRef.current, interacting);

    const immediate = pendingSyncImmediateRef.current;
    pendingSyncImmediateRef.current = false;
    commitReactCamera(cameraRef.current, immediate);

    if (keepLooping) {
      rafCameraRef.current = requestAnimationFrame(tickCameraFrame);
    } else {
      lastFrameTimeRef.current = 0;
    }
  }, [applyVisualCamera, commitReactCamera, markZoomingActive]);

  const scheduleCameraFrame = useCallback((immediate = false) => {
    if (immediate) pendingSyncImmediateRef.current = true;
    if (!rafCameraRef.current) {
      rafCameraRef.current = requestAnimationFrame(tickCameraFrame);
    }
  }, [tickCameraFrame]);

  const cancelFlyAnimation = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    isAnimatingRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      if (rafCameraRef.current) cancelAnimationFrame(rafCameraRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (zoomIdleTimerRef.current !== null) window.clearTimeout(zoomIdleTimerRef.current);
    };
  }, []);

  // Smooth fly-to animation when targetFocus changes
  useEffect(() => {
    if (!targetFocus) return;

    cancelFlyAnimation();
    isAnimatingRef.current = true;

    const startX = cameraRef.current.x;
    const startY = cameraRef.current.y;
    const startZoom = cameraRef.current.zoom;
    const destX = targetFocus.x;
    const destY = targetFocus.y;
    const destZoom = targetFocus.zoom || 1.15;

    const startTime = performance.now();
    const duration = 750; // ms
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = easeOutCubic(progress);

      const nextCam = {
        x: startX + (destX - startX) * eased,
        y: startY + (destY - startY) * eased,
        zoom: startZoom + (destZoom - startZoom) * eased,
      };
      cameraRef.current = nextCam;
      targetZoomRef.current = nextCam.zoom;

      const isDone = progress >= 1;
      if (isDone) {
        isAnimatingRef.current = false;
      }

      applyVisualCamera(nextCam, !isDone || isDraggingRef.current || isZoomingRef.current);
      commitReactCamera(nextCam, isDone);

      if (!isDone) {
        animFrameRef.current = requestAnimationFrame(animate);
      } else {
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(animate);

    return () => {
      cancelFlyAnimation();
    };
  }, [targetFocus, applyVisualCamera, cancelFlyAnimation, commitReactCamera]);

  // Native non-passive wheel listener on main canvas for smooth 120 FPS zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelFlyAnimation();

      if (containerRectRef.current.width <= 0) {
        const r = el.getBoundingClientRect();
        containerRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height };
      }

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 32;
      else if (e.deltaMode === 2) dy *= 400;
      if (dy === 0) return;

      const absDy = Math.abs(dy);
      const baseFactor = dy < 0 ? 1.15 : 0.85;
      const zoomFactor = absDy >= 20 ? baseFactor : Math.pow(baseFactor, absDy / 20);

      targetZoomRef.current = Math.min(3.5, Math.max(0.04, targetZoomRef.current * zoomFactor));
      wheelAnchorRef.current = { clientX: e.clientX, clientY: e.clientY, centerZoom: false };

      markZoomingActive();
      scheduleCameraFrame(false);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [cancelFlyAnimation, markZoomingActive, scheduleCameraFrame]);

  // Native non-passive wheel listener on minimap surface
  useEffect(() => {
    if (!showMinimap) return;
    const el = minimapSurfaceRef.current;
    if (!el) return;

    const onMinimapWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      cancelFlyAnimation();

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 32;
      else if (e.deltaMode === 2) dy *= 400;
      if (dy === 0) return;

      const absDy = Math.abs(dy);
      const baseFactor = dy < 0 ? 1.15 : 0.85;
      const zoomFactor = absDy >= 20 ? baseFactor : Math.pow(baseFactor, absDy / 20);

      targetZoomRef.current = Math.min(3.5, Math.max(0.04, targetZoomRef.current * zoomFactor));
      wheelAnchorRef.current = { clientX: 0, clientY: 0, centerZoom: true };

      markZoomingActive();
      scheduleCameraFrame(false);
    };

    el.addEventListener('wheel', onMinimapWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onMinimapWheel);
    };
  }, [showMinimap, cancelFlyAnimation, markZoomingActive, scheduleCameraFrame]);

  // Handle Mouse Down / Start Drag
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    cancelFlyAnimation();
    targetZoomRef.current = cameraRef.current.zoom;
    isDraggingRef.current = true;
    hasMovedSignificantlyRef.current = false;
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      cameraX: cameraRef.current.x,
      cameraY: cameraRef.current.y,
    };
  };

  // Handle Mouse Move (120 FPS direct GPU transform + throttled React culling)
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;

    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      hasMovedSignificantlyRef.current = true;
    }

    const currentZoom = cameraRef.current.zoom;
    cameraRef.current = {
      x: dragStartRef.current.cameraX - dx / currentZoom,
      y: dragStartRef.current.cameraY - dy / currentZoom,
      zoom: currentZoom,
    };
    scheduleCameraFrame(false);
  };

  const handleMouseUp = () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    if (rafCameraRef.current) {
      cancelAnimationFrame(rafCameraRef.current);
      rafCameraRef.current = null;
    }
    applyVisualCamera(cameraRef.current, isZoomingRef.current || isAnimatingRef.current);
    commitReactCamera(cameraRef.current, true);
  };

  // Touch handlers for mobile pan & pinch-to-zoom
  const handleTouchStart = (e: React.TouchEvent) => {
    cancelFlyAnimation();
    targetZoomRef.current = cameraRef.current.zoom;
    if (e.touches.length === 1) {
      isDraggingRef.current = true;
      hasMovedSignificantlyRef.current = false;
      dragStartRef.current = {
        clientX: e.touches[0].clientX,
        clientY: e.touches[0].clientY,
        cameraX: cameraRef.current.x,
        cameraY: cameraRef.current.y,
      };
      touchDistanceRef.current = null;
    } else if (e.touches.length === 2) {
      isDraggingRef.current = false;
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchDistanceRef.current = dist;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && isDraggingRef.current) {
      const dx = e.touches[0].clientX - dragStartRef.current.clientX;
      const dy = e.touches[0].clientY - dragStartRef.current.clientY;

      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        hasMovedSignificantlyRef.current = true;
      }

      const currentZoom = cameraRef.current.zoom;
      cameraRef.current = {
        x: dragStartRef.current.cameraX - dx / currentZoom,
        y: dragStartRef.current.cameraY - dy / currentZoom,
        zoom: currentZoom,
      };
      scheduleCameraFrame(false);
    } else if (e.touches.length === 2 && touchDistanceRef.current !== null) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const scale = dist / Math.max(1, touchDistanceRef.current);
      touchDistanceRef.current = dist;

      const prev = cameraRef.current;
      const newZoom = Math.min(3.5, Math.max(0.04, prev.zoom * scale));
      if (newZoom !== prev.zoom) {
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const rect = containerRectRef.current;
        const screenX = midX - rect.left - rect.width / 2;
        const screenY = midY - rect.top - rect.height / 2;
        cameraRef.current = {
          x: prev.x + screenX * (1 / prev.zoom - 1 / newZoom),
          y: prev.y + screenY * (1 / prev.zoom - 1 / newZoom),
          zoom: newZoom,
        };
        targetZoomRef.current = newZoom;
      }
      markZoomingActive();
      scheduleCameraFrame(false);
    }
  };

  const handleTouchEnd = () => {
    isDraggingRef.current = false;
    touchDistanceRef.current = null;
    if (rafCameraRef.current) {
      cancelAnimationFrame(rafCameraRef.current);
      rafCameraRef.current = null;
    }
    applyVisualCamera(cameraRef.current, isZoomingRef.current || isAnimatingRef.current);
    commitReactCamera(cameraRef.current, true);
  };

  // Double click / tap to zoom in
  const handleDoubleClick = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    cancelFlyAnimation();
    const rect = containerRef.current.getBoundingClientRect();
    containerRectRef.current = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    targetZoomRef.current = Math.min(3.0, targetZoomRef.current * 1.5);
    wheelAnchorRef.current = { clientX: e.clientX, clientY: e.clientY, centerZoom: false };
    markZoomingActive();
    scheduleCameraFrame(false);
  };

  // Zoom control helpers
  const zoomIn = () => {
    cancelFlyAnimation();
    targetZoomRef.current = Math.min(3.5, targetZoomRef.current * 1.3);
    wheelAnchorRef.current = { clientX: 0, clientY: 0, centerZoom: true };
    markZoomingActive();
    scheduleCameraFrame(false);
  };
  const zoomOut = () => {
    cancelFlyAnimation();
    targetZoomRef.current = Math.max(0.04, targetZoomRef.current * 0.75);
    wheelAnchorRef.current = { clientX: 0, clientY: 0, centerZoom: true };
    markZoomingActive();
    scheduleCameraFrame(false);
  };
  const resetCenter = () => {
    cancelFlyAnimation();
    cameraRef.current = { x: 0, y: 0, zoom: 0.85 };
    targetZoomRef.current = 0.85;
    applyVisualCamera(cameraRef.current, false);
    commitReactCamera(cameraRef.current, true);
  };

  // Fit All Spots into screen viewport
  const fitAllSpots = () => {
    cancelFlyAnimation();
    isAnimatingRef.current = true;

    const cW = containerRectRef.current.width || 1200;
    const cH = containerRectRef.current.height || 800;

    // Calculate zoom needed to comfortably show all spots
    const targetZoom = Math.max(0.04, Math.min(2.5, Math.min(cW / mapBounds.width, cH / mapBounds.height) * 0.9));
    const destX = mapBounds.centerX;
    const destY = mapBounds.centerY;

    const startX = cameraRef.current.x;
    const startY = cameraRef.current.y;
    const startZoom = cameraRef.current.zoom;
    const startTime = performance.now();
    const duration = 800;
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = easeOutCubic(progress);

      const nextCam = {
        x: startX + (destX - startX) * eased,
        y: startY + (destY - startY) * eased,
        zoom: startZoom + (targetZoom - startZoom) * eased,
      };
      cameraRef.current = nextCam;
      targetZoomRef.current = nextCam.zoom;

      const isDone = progress >= 1;
      if (isDone) {
        isAnimatingRef.current = false;
      }

      applyVisualCamera(nextCam, !isDone || isDraggingRef.current || isZoomingRef.current);
      commitReactCamera(nextCam, isDone);

      if (!isDone) {
        animFrameRef.current = requestAnimationFrame(animate);
      } else {
        animFrameRef.current = null;
      }
    };
    animFrameRef.current = requestAnimationFrame(animate);
  };

  // Minimap visible world boundaries calculation (adapts dynamically to camera zoom & pan)
  const minimapViewBounds = useMemo(() => {
    const canvas = minimapCanvasRef.current;
    const mW = canvas?.clientWidth || 240;
    const mH = canvas?.clientHeight || 150;
    return computeMinimapBounds(camera, mapBounds, containerW, containerH, mW, mH);
  }, [mapBounds, camera, containerW, containerH, computeMinimapBounds]);

  // Sync minimap when spots or React camera/visibility updates
  useEffect(() => {
    if (!showMinimap) return;
    drawMinimap(cameraRef.current, true);
  }, [spots, minimapViewBounds, showMinimap, drawMinimap]);

  // Viewport culling: calculate items within or near visible boundary using spatial index + hysteresis retention
  const halfViewW = (containerW / 2) / camera.zoom + 280;
  const halfViewH = (containerH / 2) / camera.zoom + 280;

  // Query spots in visible viewport via client-side spatial hash grid with hysteresis
  const allVisibleSpots = useMemo(() => {
    // When zoomed out, Overview Canvas handles all rendering for silky smooth 120FPS
    if (camera.zoom < ZOOM_LOD_THRESHOLD) {
      prevVisibleIdsRef.current = new Set();
      if (selectedSpotId || highlightedSpotId) {
        return spots.filter(s => s.id === selectedSpotId || s.id === highlightedSpotId);
      }
      return [];
    }

    const minX = camera.x - halfViewW;
    const maxX = camera.x + halfViewW;
    const minY = camera.y - halfViewH;
    const maxY = camera.y + halfViewH;

    // Buffer zone prevents destroying/remounting edge cards during minor zoom/pan wobbles without bloating DOM
    const exitPad = 280;
    const exitMinX = minX - exitPad;
    const exitMaxX = maxX + exitPad;
    const exitMinY = minY - exitPad;
    const exitMaxY = maxY + exitPad;

    const minCx = Math.floor(minX / CELL_SIZE);
    const maxCx = Math.floor(maxX / CELL_SIZE);
    const minCy = Math.floor(minY / CELL_SIZE);
    const maxCy = Math.floor(maxY / CELL_SIZE);

    const candidateIds = new Set<string>();
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const cell = spatialGridRef.current.get(`${cx}:${cy}`);
        if (cell) {
          for (const id of cell) {
            candidateIds.add(id);
          }
        }
      }
    }

    const results: Spot[] = [];
    const nextIds = new Set<string>();
    for (const id of candidateIds) {
      const s = spotCacheRef.current.get(id);
      if (!s || s.status === 'hidden') continue;
      const sW = (s.width || 170) / 2;
      const sH = (s.height || 170) / 2;
      if (!(s.x + sW < minX || s.x - sW > maxX || s.y + sH < minY || s.y - sH > maxY)) {
        results.push(s);
        nextIds.add(id);
      }
    }

    // Retain previously mounted spots within exit hysteresis band (bounded to avoid DOM bloat)
    if (results.length < 360 && prevVisibleIdsRef.current.size > 0) {
      for (const prevId of prevVisibleIdsRef.current) {
        if (nextIds.has(prevId)) continue;
        const s = spotCacheRef.current.get(prevId);
        if (!s || s.status === 'hidden') continue;
        const sW = (s.width || 170) / 2;
        const sH = (s.height || 170) / 2;
        if (!(s.x + sW < exitMinX || s.x - sW > exitMaxX || s.y + sH < exitMinY || s.y - sH > exitMaxY)) {
          results.push(s);
          nextIds.add(prevId);
          if (results.length >= 360) break;
        }
      }
    }

    // Fallback: If cache is empty yet spots prop has items, filter spots directly
    if (results.length === 0 && spots.length > 0) {
      const fallback = spots.filter(s =>
        s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY
      );
      prevVisibleIdsRef.current = new Set(fallback.map(s => s.id));
      return fallback;
    }

    prevVisibleIdsRef.current = nextIds;
    return results;
  }, [camera.x, camera.y, camera.zoom, halfViewW, halfViewH, cacheRevision, spots, selectedSpotId, highlightedSpotId]);

  // Progressive time-sliced mounting when crossing 0.20 (mounts center-out at 120 FPS while overviewCanvas backs outer cards)
  useEffect(() => {
    if (camera.zoom < ZOOM_LOD_THRESHOLD) {
      setMountLimit(INITIAL_MOUNT_BATCH);
      return;
    }
    if (mountLimit >= allVisibleSpots.length) return;
    const id = requestAnimationFrame(() => {
      setMountLimit(prev => Math.min(allVisibleSpots.length, prev + PER_FRAME_MOUNT_BATCH));
    });
    return () => cancelAnimationFrame(id);
  }, [camera.zoom, mountLimit, allVisibleSpots.length]);

  const visibleSpots = useMemo(() => {
    if (allVisibleSpots.length <= mountLimit) return allVisibleSpots;
    const camX = camera.x;
    const camY = camera.y;
    const sorted = [...allVisibleSpots].sort((a, b) => {
      const dxA = a.x - camX;
      const dyA = a.y - camY;
      const dxB = b.x - camX;
      const dyB = b.y - camY;
      return (dxA * dxA + dyA * dyA) - (dxB * dxB + dyB * dyB);
    });
    return sorted.slice(0, mountLimit);
  }, [allVisibleSpots, mountLimit, camera.x, camera.y]);

  // Level-of-Detail (LOD): Prioritize full interactive SpotCards for the closest spots
  const fullCardIds = useMemo(() => {
    if (camera.zoom < 0.40) {
      const empty = new Set<string>();
      if (selectedSpotId) empty.add(selectedSpotId);
      if (highlightedSpotId) empty.add(highlightedSpotId);
      return empty;
    }
    const s = new Set<string>();
    if (selectedSpotId) s.add(selectedSpotId);
    if (highlightedSpotId) s.add(highlightedSpotId);
    if (visibleSpots.length <= MAX_FULL_DOM_CARDS) {
      for (let i = 0; i < visibleSpots.length; i++) {
        s.add(visibleSpots[i].id);
      }
    } else {
      const camX = camera.x;
      const camY = camera.y;
      const sorted = [...visibleSpots].sort((a, b) => {
        const dxA = a.x - camX;
        const dyA = a.y - camY;
        const dxB = b.x - camX;
        const dyB = b.y - camY;
        return (dxA * dxA + dyA * dyA) - (dxB * dxB + dyB * dyB);
      });
      for (let i = 0; i < MAX_FULL_DOM_CARDS; i++) {
        s.add(sorted[i].id);
      }
    }
    return s;
  }, [visibleSpots, camera.x, camera.y, camera.zoom, selectedSpotId, highlightedSpotId]);

  // Dynamic Viewport Chunk Loader with Request Deduplication & Memory Management
  useEffect(() => {
    // If all spots are already in memory, avoid unnecessary network polling
    if (spots && spots.length > 0 && spotCacheRef.current.size >= spots.length) {
      return;
    }
    const minX = camera.x - halfViewW;
    const maxX = camera.x + halfViewW;
    const minY = camera.y - halfViewH;
    const maxY = camera.y + halfViewH;

    const minChunkX = Math.floor(minX / CHUNK_SIZE);
    const maxChunkX = Math.floor(maxX / CHUNK_SIZE);
    const minChunkY = Math.floor(minY / CHUNK_SIZE);
    const maxChunkY = Math.floor(maxY / CHUNK_SIZE);

    const missingChunks: string[] = [];
    for (let cx = minChunkX; cx <= maxChunkX; cx++) {
      for (let cy = minChunkY; cy <= maxChunkY; cy++) {
        const key = `${cx}:${cy}`;
        if (!loadedChunksRef.current.has(key) && !inFlightChunksRef.current.has(key)) {
          missingChunks.push(key);
        }
      }
    }

    if (missingChunks.length === 0) return;

    // Mark as in-flight to prevent duplicate simultaneous queries
    for (const k of missingChunks) {
      inFlightChunksRef.current.add(k);
    }

    const timer = setTimeout(async () => {
      // Abort previous in-flight request if user is rapidly panning
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const chunkMinX = minChunkX * CHUNK_SIZE;
        const chunkMaxX = (maxChunkX + 1) * CHUNK_SIZE;
        const chunkMinY = minChunkY * CHUNK_SIZE;
        const chunkMaxY = (maxChunkY + 1) * CHUNK_SIZE;

        const res = await api.getViewportSpots(
          chunkMinX,
          chunkMinY,
          chunkMaxX,
          chunkMaxY,
          camera.zoom,
          controller.signal
        );

        if (res && res.spots) {
          for (const s of res.spots) {
            indexSpot(s);
          }
          for (const k of missingChunks) {
            loadedChunksRef.current.add(k);
          }

          // Memory Management: Keep client cache bounded to prevent browser memory exhaustion
          if (spotCacheRef.current.size > MAX_CLIENT_CACHE) {
            const allSpots = Array.from(spotCacheRef.current.values());
            allSpots.sort((a, b) => {
              const distA = Math.hypot(a.x - camera.x, a.y - camera.y);
              const distB = Math.hypot(b.x - camera.x, b.y - camera.y);
              return distB - distA; // furthest first
            });
            const spotsToRemove = allSpots.slice(0, allSpots.length - MAX_CLIENT_CACHE);
            for (const rem of spotsToRemove) {
              spotCacheRef.current.delete(rem.id);
            }

            // Rebuild spatial grid for active bounded cache
            spatialGridRef.current.clear();
            for (const activeSpot of spotCacheRef.current.values()) {
              const halfW = (activeSpot.width || 170) / 2;
              const halfH = (activeSpot.height || 170) / 2;
              const sMinCx = Math.floor((activeSpot.x - halfW) / CELL_SIZE);
              const sMaxCx = Math.floor((activeSpot.x + halfW) / CELL_SIZE);
              const sMinCy = Math.floor((activeSpot.y - halfH) / CELL_SIZE);
              const sMaxCy = Math.floor((activeSpot.y + halfH) / CELL_SIZE);
              for (let cx = sMinCx; cx <= sMaxCx; cx++) {
                for (let cy = sMinCy; cy <= sMaxCy; cy++) {
                  const key = `${cx}:${cy}`;
                  let cell = spatialGridRef.current.get(key);
                  if (!cell) {
                    cell = new Set<string>();
                    spatialGridRef.current.set(key, cell);
                  }
                  cell.add(activeSpot.id);
                }
              }
            }
            loadedChunksRef.current.clear();
          }

          setCacheRevision(r => r + 1);
        }
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.warn('Viewport chunk load warning:', err);
        }
      } finally {
        for (const k of missingChunks) {
          inFlightChunksRef.current.delete(k);
        }
      }
    }, 100);

    return () => {
      clearTimeout(timer);
    };
  }, [camera.x, camera.y, camera.zoom, halfViewW, halfViewH, indexSpot]);

  // Exclusive DOM owner for world transform & overview/DOM handoff (prevents React overwriting live 120FPS transforms)
  useLayoutEffect(() => {
    const interacting = isDraggingRef.current || isZoomingRef.current || isAnimatingRef.current;
    applyVisualCamera(cameraRef.current, interacting);

    const ovCanvas = overviewCanvasRef.current;
    if (ovCanvas) {
      if (cameraRef.current.zoom >= ZOOM_LOD_THRESHOLD && visibleSpots.length >= allVisibleSpots.length) {
        ovCanvas.style.display = 'none';
      } else if (cameraRef.current.zoom < ZOOM_LOD_THRESHOLD) {
        ovCanvas.style.display = 'block';
        drawOverviewCanvas(cameraRef.current);
      }
    }
  }, [spots, selectedSpotId, highlightedSpotId, heroImgReady, containerSize, visibleSpots.length, allVisibleSpots.length, camera.zoom, applyVisualCamera, drawOverviewCanvas]);

  // Handle Canvas Click (detects spot clicks when zoomed out)
  const handleCanvasClick = (e: React.MouseEvent) => {
    if (hasMovedSignificantlyRef.current) return;
    const cur = cameraRef.current;
    if (cur.zoom >= ZOOM_LOD_THRESHOLD) return;
    if (!containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const mouseScreenX = e.clientX - rect.left - rect.width / 2;
    const mouseScreenY = e.clientY - rect.top - rect.height / 2;
    const worldX = cur.x + mouseScreenX / cur.zoom;
    const worldY = cur.y + mouseScreenY / cur.zoom;

    for (let i = spots.length - 1; i >= 0; i--) {
      const s = spots[i];
      if (s.status === 'hidden') continue;
      const isHero = s.id === 'sp_spotpop_hero' || Boolean(s.isPermanentCenter);
      const spotW = isHero ? (s.width || 480) : (s.width || 170);
      const spotH = isHero ? (s.height || 316) : (s.height || (s.tier === 'big_pop' ? 210 : 170));
      const halfW = spotW / 2;
      const halfH = spotH / 2;

      if (
        worldX >= s.x - halfW &&
        worldX <= s.x + halfW &&
        worldY >= s.y - halfH &&
        worldY <= s.y + halfH
      ) {
        onSelectSpot(s);
        return;
      }
    }
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== containerRef.current) return;
    const step = 120 / Math.max(0.25, cameraRef.current.zoom);
    const panBy = (dx: number, dy: number) => {
      cancelFlyAnimation();
      const next = { ...cameraRef.current, x: cameraRef.current.x + dx, y: cameraRef.current.y + dy };
      cameraRef.current = next;
      applyVisualCamera(next, false);
      commitReactCamera(next, true);
    };
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        panBy(-step, 0);
        break;
      case 'ArrowRight':
        e.preventDefault();
        panBy(step, 0);
        break;
      case 'ArrowUp':
        e.preventDefault();
        panBy(0, -step);
        break;
      case 'ArrowDown':
        e.preventDefault();
        panBy(0, step);
        break;
      case '+':
      case '=':
        e.preventDefault();
        zoomIn();
        break;
      case '-':
      case '_':
        e.preventDefault();
        zoomOut();
        break;
      case '0':
        e.preventDefault();
        resetCenter();
        break;
      case 'f':
      case 'F':
        e.preventDefault();
        fitAllSpots();
        break;
    }
  };

  const isHighZoom = camera.zoom > 1.05;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="application"
      aria-label="SpotPop Infinite Canvas — Use arrow keys to pan, + or - to zoom, 0 to center, F to fit all"
      onKeyDown={handleCanvasKeyDown}
      className="relative w-full h-full overflow-hidden select-none cursor-grab active:cursor-grabbing bg-[#090A0F] focus:outline-none"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onClick={handleCanvasClick}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onDoubleClick={handleDoubleClick}
      style={{
        backgroundImage: `
          radial-gradient(circle at 50% 50%, rgba(255, 46, 147, 0.08) 0%, transparent 65%),
          radial-gradient(circle, rgba(255,255,255,0.06) 1px, transparent 1px)
        `,
        backgroundSize: '100% 100%, 36px 36px',
      }}
    >
      {/* High-Performance Hardware-Accelerated Overview Canvas (Controlled exclusively via overviewCanvasRef) */}
      <canvas
        ref={overviewCanvasRef}
        className="absolute inset-0 pointer-events-none w-full h-full"
      />
      {/* Canvas World Container (Transform & willChange owned exclusively by applyVisualCamera) */}
      <div
        ref={worldRef}
        className="absolute top-1/2 left-1/2 w-0 h-0 canvas-world"
        style={{
          transformOrigin: '0 0',
        }}
      >
        {/* Living Background Cluster Decoration */}
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none opacity-20"
          style={{
            width: 1400,
            height: 1400,
            background: 'radial-gradient(circle, rgba(255,46,147,0.3) 0%, rgba(255,184,0,0.12) 40%, transparent 70%)',
          }}
        />

        {/* Spots Rendered on Canvas */}
        {visibleSpots.map((spot) => {
          const isHero = spot.id === 'sp_spotpop_hero' || Boolean(spot.isPermanentCenter);
          return (
            <CanvasSpotItem
              key={spot.id}
              spot={spot}
              isSelected={selectedSpotId === spot.id}
              isHighlighted={highlightedSpotId === spot.id}
              isFullCard={isHero || fullCardIds.has(spot.id)}
              isHighZoom={isHighZoom}
              onSelectSpot={stableOnSelectSpot}
              hasMovedSignificantlyRef={hasMovedSignificantlyRef}
            />
          );
        })}
      </div>

      {/* Floating Canvas HUD Controls (Top-Right, >=44x44px touch targets) */}
      <div className="absolute top-28 sm:top-24 right-3 sm:right-4 z-30 flex flex-col gap-1.5 sm:gap-2">
        <button
          onClick={onToggleMinimap}
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-all shadow-lg active:scale-95 cursor-pointer ${showMinimap
              ? 'bg-[#FF2E93] text-white shadow-pink-500/30 ring-2 ring-[#FF2E93]/50'
              : 'bg-black/60 backdrop-blur-md text-slate-300 hover:text-white border border-white/10 hover:bg-black/80'
            }`}
          title="Toggle World Map"
          aria-label="Toggle World Map"
        >
          <AppIcon name="map" size={18} />
        </button>

        <button
          onClick={zoomIn}
          className="w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-slate-200 hover:text-white border border-white/10 flex items-center justify-center shadow-lg active:scale-95 transition-all cursor-pointer"
          title="Zoom In"
          aria-label="Zoom In"
        >
          <AppIcon name="zoom-in" size={18} />
        </button>

        <button
          onClick={zoomOut}
          className="w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-slate-200 hover:text-white border border-white/10 flex items-center justify-center shadow-lg active:scale-95 transition-all cursor-pointer"
          title="Zoom Out"
          aria-label="Zoom Out"
        >
          <AppIcon name="zoom-out" size={18} />
        </button>

        <button
          onClick={fitAllSpots}
          className="w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-slate-200 hover:text-white border border-white/10 flex items-center justify-center shadow-lg active:scale-95 transition-all cursor-pointer"
          title="Fit Entire Map"
          aria-label="Fit Entire Map"
        >
          <AppIcon name="fullscreen" size={18} />
        </button>

        <button
          onClick={resetCenter}
          className="w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-slate-200 hover:text-white border border-white/10 flex items-center justify-center shadow-lg active:scale-95 transition-all cursor-pointer"
          title="Center Canvas"
          aria-label="Center Canvas"
        >
          <AppIcon name="crosshair" size={18} />
        </button>

        {onOpenHelpReport && (
          <button
            onClick={onOpenHelpReport}
            className="w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-pink-400 hover:text-pink-300 border border-pink-500/30 hover:border-pink-500/60 flex items-center justify-center shadow-lg active:scale-95 transition-all cursor-pointer"
            title="Help & Report Issue"
            aria-label="Help & Report Issue"
          >
            <AppIcon name="flag" size={17} />
          </button>
        )}
      </div>

      {/* Floating Interactive World Radar MiniMap (Bottom-Left) */}
      {showMinimap && (
        <div className="absolute bottom-20 left-3 sm:bottom-20 sm:left-6 z-30 w-48 sm:w-60 rounded-2xl bg-[#0B0D14]/90 backdrop-blur-xl border border-white/15 shadow-2xl overflow-hidden animate-fade-in flex flex-col">
          {/* Header Bar */}
          <div className="flex items-center justify-between px-3 py-1.5 sm:py-2 border-b border-white/10 bg-white/5 select-none">
            <div className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-white">
              <span className="w-2 h-2 rounded-full bg-[#FF2E93] animate-pulse" />
              <span className="uppercase tracking-wider font-extrabold text-white text-[11px] sm:text-xs">Pop World</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={fitAllSpots}
                className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-[#FF2E93] hover:text-white text-slate-200 text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer shadow-xs active:scale-95"
                title="Zoom out canvas to fit all spots"
              >
                Fit All
              </button>
              <button
                onClick={onToggleMinimap}
                className="w-6 h-6 rounded-md hover:bg-white/15 text-slate-400 hover:text-white flex items-center justify-center text-xs transition-colors cursor-pointer"
                title="Close Map"
                aria-label="Close Map"
              >
                <AppIcon name="close" size="xs" />
              </button>
            </div>
          </div>

          {/* Map Surface with HTML5 Canvas & Live Viewport indicator */}
          <div
            ref={minimapSurfaceRef}
            className="relative w-full h-32 sm:h-40 bg-[#090A0F] cursor-crosshair overflow-hidden touch-none select-none"
            onPointerDown={(e) => {
              cancelFlyAnimation();
              isMinimapInteractingRef.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              const ratioX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const ratioY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
              const mW = minimapCanvasRef.current?.clientWidth || rect.width || 240;
              const mH = minimapCanvasRef.current?.clientHeight || rect.height || 150;
              const bounds = computeMinimapBounds(
                cameraRef.current,
                mapBoundsRef.current,
                containerRectRef.current.width || 1200,
                containerRectRef.current.height || 800,
                mW,
                mH
              );
              cameraRef.current = {
                ...cameraRef.current,
                x: bounds.viewMinX + ratioX * bounds.viewWidth,
                y: bounds.viewMinY + ratioY * bounds.viewHeight,
              };
              scheduleCameraFrame(false);
            }}
            onPointerMove={(e) => {
              if (!isMinimapInteractingRef.current) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratioX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const ratioY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
              const mW = minimapCanvasRef.current?.clientWidth || rect.width || 240;
              const mH = minimapCanvasRef.current?.clientHeight || rect.height || 150;
              const bounds = computeMinimapBounds(
                cameraRef.current,
                mapBoundsRef.current,
                containerRectRef.current.width || 1200,
                containerRectRef.current.height || 800,
                mW,
                mH
              );
              cameraRef.current = {
                ...cameraRef.current,
                x: bounds.viewMinX + ratioX * bounds.viewWidth,
                y: bounds.viewMinY + ratioY * bounds.viewHeight,
              };
              scheduleCameraFrame(false);
            }}
            onPointerUp={(e) => {
              isMinimapInteractingRef.current = false;
              scheduleCameraFrame(true);
              try {
                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
              } catch { }
            }}
            onPointerCancel={() => {
              isMinimapInteractingRef.current = false;
              scheduleCameraFrame(true);
            }}
          >
            <canvas
              ref={minimapCanvasRef}
              className="w-full h-full block pointer-events-none"
            />

            {/* Live Viewport Indicator Rectangle ("Where User Is") */}
            {(() => {
              const { viewMinX, viewMinY, viewWidth, viewHeight } = minimapViewBounds;
              const viewWorldW = containerW / camera.zoom;
              const viewWorldH = containerH / camera.zoom;
              const viewWorldLeft = camera.x - viewWorldW / 2;
              const viewWorldTop = camera.y - viewWorldH / 2;

              const vpLeftPercent = ((viewWorldLeft - viewMinX) / viewWidth) * 100;
              const vpTopPercent = ((viewWorldTop - viewMinY) / viewHeight) * 100;
              const vpWidthPercent = (viewWorldW / viewWidth) * 100;
              const vpHeightPercent = (viewWorldH / viewHeight) * 100;

              // Visual indicator sizing clamped to container
              const renderW = Math.max(4, Math.min(100, vpWidthPercent));
              const renderH = Math.max(4, Math.min(100, vpHeightPercent));
              const renderLeft = Math.max(0, Math.min(100 - renderW, vpLeftPercent));
              const renderTop = Math.max(0, Math.min(100 - renderH, vpTopPercent));

              return (
                <div
                  ref={minimapViewportRef}
                  className="absolute border-2 border-[#FF2E93] bg-[#FF2E93]/20 rounded-xs pointer-events-none"
                  style={{
                    left: `${renderLeft}%`,
                    top: `${renderTop}%`,
                    width: `${renderW}%`,
                    height: `${renderH}%`,
                    boxShadow: '0 0 12px rgba(255,46,147,0.7), inset 0 0 6px rgba(255,46,147,0.3)',
                  }}
                >
                  {/* Center Crosshair Dot */}
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white shadow-xs" />
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
