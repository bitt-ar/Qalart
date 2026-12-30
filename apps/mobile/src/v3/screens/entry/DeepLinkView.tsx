'use client';

import type { LocaleCode } from '@qalart/shared';
import { Sheet } from '@/v3/motion';
import { Button, Row } from '@/v3/ui';
import { useV3RootProps } from './v3Scope';
import './entry.css';

export interface DeepLinkViewProps {
  locale: LocaleCode;
  title: string;
  body: string;
  loading: boolean;
  joining: boolean;
  invalid: boolean;
  loadingLabel: string;
  invalidMessage: string;
  storeName: string;
  storeLabel: string;
  queueName: string;
  queueLabel: string;
  code: string;
  codeLabel: string;
  confirmLabel: string;
  joiningLabel: string;
  cancelLabel: string;
  closeLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DeepLinkView({
  locale,
  title,
  body,
  loading,
  joining,
  invalid,
  loadingLabel,
  invalidMessage,
  storeName,
  storeLabel,
  queueName,
  queueLabel,
  code,
  codeLabel,
  confirmLabel,
  joiningLabel,
  cancelLabel,
  closeLabel,
  onConfirm,
  onCancel,
}: DeepLinkViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-entry-host v3-overlay-host');

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      data-testid="deeplink-confirm-modal"
    >
      <Sheet open onClose={() => { if (!joining) onCancel(); }} ariaLabel={title} title={title}>
        {loading ? (
          <div role="status">
            <p className="lead">{loadingLabel}</p>
            <div className="v3-dl-prg" aria-hidden="true"><i /></div>
          </div>
        ) : invalid ? (
          <div role="alert">
            <p className="lead">{invalidMessage}</p>
          </div>
        ) : (
          <div data-testid="deeplink-store-preview">
            <p className="lead">{body}</p>
            <div className="rws">
              <Row icon="store" title={storeName} subtitle={storeLabel} />
              <Row icon="users" title={queueName} subtitle={queueLabel} />
              <Row
                icon="qr"
                title={<bdi className="num">{code}</bdi>}
                subtitle={codeLabel}
              />
            </div>
          </div>
        )}
        <div className="b2" style={{ marginTop: 14 }}>
          <Button variant="s" disabled={joining} onClick={onCancel}>
            {invalid ? closeLabel : cancelLabel}
          </Button>
          <Button variant="p" disabled={loading || joining || invalid} onClick={onConfirm}>
            {joining ? joiningLabel : confirmLabel}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
