'use client';

import { useMemo } from 'react';
import { encodeQrRoundedData } from '@/lib/qr-encode';

export interface RealQrCodeProps {
  payload: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  margin?: number;
  label?: string;
  className?: string;
}

/**
 * Real scannable offline QR code rendered in the approved v3 style:
 * rounded module dots (`r=0.47`), rounded finder squares (`rx=1.9` outer / `rx=1` inner),
 * Error Correction Level M, high contrast, and a strict 4-module quiet zone.
 */
export function RealQrCode({
  payload,
  size = 196,
  fgColor = '#10201A',
  bgColor = '#FFFFFF',
  margin = 4,
  label = 'QR Code',
  className,
}: RealQrCodeProps) {
  const encoded = useMemo(() => {
    try {
      return encodeQrRoundedData(payload, margin);
    } catch {
      return null;
    }
  }, [payload, margin]);

  if (!encoded) {
    return null;
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${encoded.dim} ${encoded.dim}`}
      width={size}
      height={size}
      role="img"
      aria-label={label}
      data-qr-payload={payload}
      className={className ? `q-real-qr ${className}` : 'q-real-qr'}
      style={{
        display: 'block',
        borderRadius: 12,
        background: bgColor,
        maxWidth: '100%',
        height: 'auto',
      }}
    >
      <rect width="100%" height="100%" fill={bgColor} />
      <g fill={fgColor}>
        {encoded.dots.map((dot, idx) => (
          <circle key={idx} cx={dot.cx} cy={dot.cy} r={0.47} />
        ))}
      </g>
      {encoded.finders.map((f, idx) => (
        <g key={idx}>
          <rect
            x={f.x + 0.5}
            y={f.y + 0.5}
            width={6}
            height={6}
            rx={1.9}
            fill="none"
            stroke={fgColor}
            strokeWidth={1}
          />
          <rect
            x={f.x + 2}
            y={f.y + 2}
            width={3}
            height={3}
            rx={1}
            fill={fgColor}
          />
        </g>
      ))}
    </svg>
  );
}
