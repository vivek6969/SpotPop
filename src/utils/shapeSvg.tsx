import React from 'react';
import type { SpotLayer } from '../types';

export const LAYER_SHAPES: {
  id: NonNullable<SpotLayer['shapeType']>;
  label: string;
  icon: string;
}[] = [
  { id: 'heart', label: 'Heart', icon: '💖' },
  { id: 'star', label: 'Star', icon: '⭐' },
  { id: 'circle', label: 'Circle', icon: '⭕' },
  { id: 'rectangle', label: 'Box', icon: '⬛' },
  { id: 'arrow', label: 'Arrow', icon: '➡️' },
  { id: 'speech_bubble', label: 'Bubble', icon: '💬' },
  { id: 'cloud', label: 'Cloud', icon: '☁️' },
  { id: 'diamond', label: 'Diamond', icon: '💎' },
  { id: 'flower', label: 'Flower', icon: '🌸' },
  { id: 'lightning', label: 'Bolt', icon: '⚡' },
];

export const renderShapeLayerSvg = (layer: SpotLayer): React.ReactNode => {
  const fill = layer.fillColor || '#FF2E93';
  const rawBorderW = layer.borderWidth || layer.outlineWidth || 0;
  const stroke = rawBorderW > 0 ? (layer.borderColor || layer.outlineColor || '#FFFFFF') : 'none';
  // Scale UI px border neatly into 24x24 SVG viewBox space
  const strokeWidth = rawBorderW > 0 ? Math.max(0.6, rawBorderW * 0.45) : 0;
  const svgProps: React.SVGProps<SVGSVGElement> = {
    viewBox: '0 0 24 24',
    className: 'w-full h-full overflow-visible',
    style:
      layer.shadowBlur && layer.shadowBlur > 0
        ? {
            filter: `drop-shadow(${layer.shadowOffsetX || 0}px ${layer.shadowOffsetY || 0}px ${layer.shadowBlur}px ${layer.shadowColor || 'rgba(0,0,0,0.8)'})`,
          }
        : undefined,
  };

  const commonShapeProps = {
    fill,
    stroke,
    strokeWidth,
    paintOrder: 'stroke' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (layer.shapeType) {
    case 'circle':
      return (
        <svg {...svgProps}>
          <circle cx="12" cy="12" r="10" {...commonShapeProps} />
        </svg>
      );
    case 'heart':
      return (
        <svg {...svgProps}>
          <path
            d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
            {...commonShapeProps}
          />
        </svg>
      );
    case 'star':
      return (
        <svg {...svgProps}>
          <polygon
            points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
            {...commonShapeProps}
          />
        </svg>
      );
    case 'arrow':
      return (
        <svg {...svgProps}>
          <path
            d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z"
            {...commonShapeProps}
          />
        </svg>
      );
    case 'cloud':
      return (
        <svg {...svgProps}>
          <path
            d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z"
            {...commonShapeProps}
          />
        </svg>
      );
    case 'lightning':
      return (
        <svg {...svgProps}>
          <polygon points="7 2 17 2 12 11 18 11 7 22 9 13 4 13 7 2" {...commonShapeProps} />
        </svg>
      );
    case 'diamond':
      return (
        <svg {...svgProps}>
          <polygon points="12 2 22 9 12 22 2 9 12 2" {...commonShapeProps} />
        </svg>
      );
    case 'flower':
      return (
        <svg {...svgProps}>
          <path
            d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm6-4c0-1.1-.9-2-2-2s-2 .9-2 2 .9 2 2 2 2-.9 2-2zm-8 0c0-1.1-.9-2-2-2s-2 .9-2 2 .9 2 2 2 2-.9 2-2zm2-2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"
            {...commonShapeProps}
          />
        </svg>
      );
    case 'speech_bubble':
      return (
        <svg {...svgProps}>
          <path
            d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"
            {...commonShapeProps}
          />
        </svg>
      );
    case 'rectangle':
    default:
      return (
        <svg {...svgProps}>
          <rect x="2" y="4" width="20" height="16" rx="3" {...commonShapeProps} />
        </svg>
      );
  }
};
