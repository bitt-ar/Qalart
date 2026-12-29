'use client';

import { useMemo } from 'react';
import { encodeQrPath } from '@/lib/qr-encode';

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
 * Real scannable offline QR code rendered as crisp vector SVG modules.
 * Preserves high foreground/background contrast and a clean quiet zone
 * so phone cameras and Qalart's built-in scanner decode it instantaneously.
 */
export function RealQrCode({
  payload,
  size = 184,
  fgColor = '#1B241E',
  bgColor = '#FFFFFF',
  margin = 2,
  label = 'QR Code',
  className,
}: RealQrCodeProps) {
  const encoded = useMemo(() => {
    try {
      return encodeQrPath(payload, margin);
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
      shapeRendering="crispEdges"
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
      <path fill={fgColor} d={encoded.pathData} />
    </svg>
  );
}
