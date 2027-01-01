import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseJoinPayload } from '@qalart/shared';
import { RealQrCode } from '@/components/RealQrCode';
import { buildJoinQrPayload, encodeQrPath, encodeQrRoundedData } from '@/lib/qr-encode';

const KOTLIN_JOIN_REGEX =
  /^(?:qalart:\/\/join\?code=([A-Z0-9]{6,16})(?:&t=([A-Za-z0-9_-]{8,64}))?|https:\/\/qalart\.quantomatter\.uk\/j\/([A-Z0-9]{6,16}))$/;

describe('Real scannable QR codes', () => {
  it('builds main-queue and sub-queue payloads matching JoinPayloadParser.kt and @qalart/shared', () => {
    const mainPayload = buildJoinQrPayload('cam4qc');
    expect(mainPayload).toBe('https://qalart.quantomatter.uk/j/CAM4QC');
    expect(KOTLIN_JOIN_REGEX.test(mainPayload)).toBe(true);
    const parsedMain = parseJoinPayload(mainPayload);
    expect(parsedMain).toMatchObject({
      code: 'CAM4QC',
    });
    expect(parsedMain?.inviteToken).toBeUndefined();

    const subPayload = buildJoinQrPayload('win001');
    expect(subPayload).toBe('https://qalart.quantomatter.uk/j/WIN001');
    expect(KOTLIN_JOIN_REGEX.test(subPayload)).toBe(true);
    const parsedSub = parseJoinPayload(subPayload);
    expect(parsedSub).toMatchObject({
      code: 'WIN001',
    });

    expect(buildJoinQrPayload('bad!')).toBe('');
  });

  it('encodes valid SVG QR matrix paths offline and renders RealQrCode', () => {
    const payload = buildJoinQrPayload('CAM4QC');
    const encoded = encodeQrPath(payload, 2);
    expect(encoded).not.toBeNull();
    expect(encoded!.dim).toBeGreaterThan(21);
    expect(encoded!.pathData.startsWith('M')).toBe(true);

    render(<RealQrCode payload={payload} size={184} label="Queue QR" />);
    const svg = screen.getByRole('img', { name: 'Queue QR' });
    expect(svg).toHaveAttribute('data-qr-payload', payload);
    const rounded = encodeQrRoundedData(payload, 4);
    expect(rounded).not.toBeNull();
    expect(svg.querySelectorAll('circle').length).toBe(rounded!.dots.length);
    expect(svg.querySelectorAll('rect[fill="none"]').length).toBe(3);
  });
});
