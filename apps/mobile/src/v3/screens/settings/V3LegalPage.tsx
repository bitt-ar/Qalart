'use client';

import { t, type LocaleCode, type ThemePalette } from '@qalart/shared';
import { useCallback, useEffect, useState } from 'react';
import type { StackPageEntry } from '@/v3/motion';
import { Icon, Page } from '@/v3/ui';
import { V3BackSwipeHost } from './V3BackSwipeStack';

export type V3LegalKind = 'page' | 'faq' | 'terms' | 'privacy';

export interface V3LegalPageProps {
  locale: LocaleCode;
  initialKind: V3LegalKind;
  tabLabels: { page: string; faq: string; terms: string; privacy: string };
  faqs: ReadonlyArray<{ q: string; a: string }>;
  termsSections: ReadonlyArray<{ h: string; p: string }>;
  privacySections: ReadonlyArray<{ h: string; p: string }>;
  theme?: ThemePalette;
  isDark?: boolean;
  onClose: () => void;
}

/**
 * Exact prototype `SC.legal` (`page` Help hub, `faq` accordions, `terms`/`privacy` numbered lists)
 * with word-for-word legal text from the app and 1:1 edge drag-back.
 */
export function V3LegalPage({
  locale,
  initialKind,
  tabLabels,
  faqs,
  termsSections,
  privacySections,
  theme,
  isDark,
  onClose,
}: V3LegalPageProps) {
  const [stack, setStack] = useState<V3LegalKind[]>([initialKind]);
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

  useEffect(() => {
    setStack([initialKind]);
  }, [initialKind]);

  const activeKind = stack[stack.length - 1] ?? initialKind;

  const pushKind = useCallback((kind: V3LegalKind) => {
    setStack((prev) => (prev[prev.length - 1] === kind ? prev : [...prev, kind]));
  }, []);

  const handlePop = useCallback(() => {
    if (stack.length > 1) {
      setStack((prev) => prev.slice(0, -1));
      return;
    }
    onClose();
  }, [onClose, stack.length]);

  const contactCard = (
    <a
      className="askb"
      href="https://quantomatter.uk"
      target="_blank"
      rel="noopener noreferrer"
    >
      <Icon name="mail" />
      <span>
        <b>{t(locale, 'drawer.contactUs')}</b>
        <small>quantomatter.uk</small>
      </span>
      <Icon name="fw" />
    </a>
  );

  const renderKind = (kind: V3LegalKind) => {
    if (kind === 'page') {
      const cards: ReadonlyArray<{
        id: 'faq' | 'terms' | 'privacy';
        icon: 'help' | 'edit' | 'box';
        colorKey: 'b' | 'a' | 'e';
        subKey: 'about.faqSub' | 'about.termsSub' | 'about.privacySub';
      }> = [
        { id: 'faq', icon: 'help', colorKey: 'b', subKey: 'about.faqSub' },
        { id: 'terms', icon: 'edit', colorKey: 'a', subKey: 'about.termsSub' },
        { id: 'privacy', icon: 'box', colorKey: 'e', subKey: 'about.privacySub' },
      ];
      return (
        <Page
          title={t(locale, 'about.helpAndLegal')}
          colorKey="t"
          className="lgp"
          backLabel={t(locale, 'common.back')}
          onBack={handlePop}
        >
          <div className="hlp">
            {cards.map((card) => (
              <button
                key={card.id}
                type="button"
                className={`k-${card.colorKey}`}
                onClick={() => pushKind(card.id)}
              >
                <Icon name={card.icon} />
                <b>{tabLabels[card.id]}</b>
                <small>{t(locale, card.subKey)}</small>
              </button>
            ))}
          </div>
          {contactCard}
          <p className="hint">
            {tabLabels.page} · {t(locale, 'about.version')}
          </p>
        </Page>
      );
    }

    if (kind === 'faq') {
      return (
        <Page
          title={tabLabels.faq}
          subtitle={t(locale, 'about.faqSub')}
          colorKey="t"
          className="lgp"
          backLabel={t(locale, 'common.back')}
          onBack={handlePop}
        >
          <div className="fqs">
            {faqs.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div className={`faq${isOpen ? ' on' : ''}`} key={idx}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                  >
                    <span>{item.q}</span>
                    <Icon name={isOpen ? 'minus' : 'plus'} />
                  </button>
                  {isOpen ? <p>{item.a}</p> : null}
                </div>
              );
            })}
          </div>
          {contactCard}
        </Page>
      );
    }

    const sections = kind === 'terms' ? termsSections : privacySections;
    const title =
      kind === 'terms' ? t(locale, 'legal.termsTitle') : t(locale, 'legal.privacyTitle');
    const subtitle =
      kind === 'terms' ? t(locale, 'about.termsSub') : t(locale, 'about.privacySub');

    return (
      <Page
        title={title}
        subtitle={subtitle}
        colorKey="t"
        className="lgp"
        backLabel={t(locale, 'common.back')}
        onBack={handlePop}
      >
        <ol className="lgx">
          {sections.map((section, idx) => (
            <li key={idx}>
              <b className="num">{idx + 1}</b>
              <div>
                <h2>{section.h.replace(/^\s*\d+[.)]\s*/, '')}</h2>
                <p>{section.p}</p>
              </div>
            </li>
          ))}
        </ol>
        {contactCard}
      </Page>
    );
  };

  const pages: StackPageEntry[] = stack.map((kind, idx) => ({
    key: `legal-${idx}-${kind}`,
    render: () => renderKind(kind),
  }));

  const ariaLabel =
    activeKind === 'terms'
      ? t(locale, 'legal.termsTitle')
      : activeKind === 'privacy'
        ? t(locale, 'legal.privacyTitle')
        : tabLabels.page;

  return (
    <V3BackSwipeHost
      locale={locale}
      theme={theme}
      isDark={isDark}
      zIndex={52}
      pages={pages}
      onPop={handlePop}
      role="dialog"
      ariaModal
      portalToQRoot
      ariaLabel={ariaLabel}
    />
  );
}
