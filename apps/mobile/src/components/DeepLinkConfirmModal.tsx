'use client';

import {
  t,
  type LocaleCode,
  type ParsedJoinPayload,
  type PublicQueue,
  type PublicStore,
} from '@qalart/shared';
import { DeepLinkView } from '@/v3/screens/entry/DeepLinkView';

export interface DeepLinkConfirmModalProps {
  locale: LocaleCode;
  payload: ParsedJoinPayload;
  loading: boolean;
  joining: boolean;
  lookupError: string | null;
  queue: PublicQueue | null;
  store: PublicStore | null;
  onConfirm: () => void;
  onCancel: () => void;
}

const STORE_LABEL: Record<LocaleCode, string> = {
  en: 'Business',
  ar: 'المكان',
  fr: 'Établissement',
  es: 'Lugar',
  de: 'Geschäft',
  tr: 'İşletme',
};

export function DeepLinkConfirmModal({
  locale,
  payload,
  loading,
  joining,
  lookupError,
  queue,
  store,
  onConfirm,
  onCancel,
}: DeepLinkConfirmModalProps) {
  const queueMatches =
    queue !== null && queue.code.toUpperCase() === payload.code.toUpperCase();
  const invalid = !loading && (Boolean(lookupError) || !queue || !queueMatches);

  return (
    <DeepLinkView
      locale={locale}
      title={t(locale, 'deeplink.title')}
      body={t(locale, 'deeplink.queueLabel')}
      loading={loading}
      joining={joining}
      invalid={invalid}
      loadingLabel={t(locale, 'deeplink.loading')}
      invalidMessage={lookupError ?? t(locale, 'deeplink.invalid')}
      storeName={store?.displayName ?? queue?.name ?? payload.code}
      storeLabel={STORE_LABEL[locale]}
      queueName={queue?.name ?? payload.code}
      queueLabel={t(locale, 'deeplink.queueLabel')}
      code={payload.code}
      codeLabel={t(locale, 'guest.codeShort')}
      confirmLabel={t(locale, 'deeplink.confirmBtn')}
      joiningLabel={t(locale, 'guest.joining')}
      cancelLabel={t(locale, 'deeplink.cancelBtn')}
      closeLabel={t(locale, 'common.close')}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
