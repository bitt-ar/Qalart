'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDelayedPresence } from '@/lib/motion';
import { QIcon } from './QalartArt';

export type LegalKind = 'terms' | 'privacy' | 'faq';

interface LegalModalProps {
  kind: LegalKind;
  locale: LocaleCode;
  onClose: () => void;
}

const FAQS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: 'How do queue codes and ticket numbers work?',
    a: 'Each counter gets a short queue code such as QAL-849. Guests join by scanning the counter QR or entering that code, then receive a ticket number like #A-042 that moves from Waiting to Called and Ready.',
  },
  {
    q: 'Can I run a counter alone or with a team?',
    a: 'Yes. Solo counters count toward your 2-counter quota and keep a simple serving line. Team counters are shared with your crew through a team queue code, so everyone can call and serve from the same list.',
  },
  {
    q: 'How do customer order-ahead passes work?',
    a: 'When Customer Order-Ahead is enabled in Store & Printer, guests can add menu items to their pass. Orders appear on the live ticket tray with prices and stock, ready for the counter to prepare.',
  },
  {
    q: 'How are expenses and reports calculated?',
    a: 'Wallet profit is sales minus logged expenses for the selected period. Every logged expense uses Quantity multiplied by Unit Price, and the sales ledger is merged with expenses in the history feed.',
  },
  {
    q: 'Where does the 80mm thermal printer connect?',
    a: 'The printer accepts a local IPv4 address and port, usually port 9100 for ESC/POS printers. Use Test Print to check the connection and confirm the receipt footer before saving.',
  },
  {
    q: 'What happens when a queue is archived?',
    a: 'Closed queues and past tickets move to Archive as read-only records. You can inspect them, view the archived QR code, reprint a receipt, or delete selected items after confirmation.',
  },
  {
    q: 'Do notifications and team invites sync?',
    a: 'Alerts for team invites, new order-ahead items and printer status appear in the Bell sheet. You can mark all read or clear alerts, and new team invitations can be accepted or declined from the same sheet.',
  },
];

const TERMS_SECTIONS: ReadonlyArray<{ h: string; p: string }> = [
  {
    h: 'Using Qalart',
    p: 'Qalart provides queue management, guest passes, counter tools, wallet tracking and team collaboration for food and beverage stores. By using the app you agree to operate counters fairly and keep your store details accurate.',
  },
  {
    h: 'Counter Limits & Quotas',
    p: 'Solo counters are limited by the quota shown in the app. Shared team counters require an active team membership. Codes and passes are intended for your store and its guests only.',
  },
  {
    h: 'Orders & Payments',
    p: 'Order-ahead and logged expenses are records you manage inside Qalart. Qalart does not process card payments or hold customer funds; settle payments directly at your counter.',
  },
  {
    h: 'Acceptable Use',
    p: 'Do not attempt to disrupt queues, impersonate other stores, or misuse team invitations. Accounts that abuse the service may have counters or team access limited.',
  },
  {
    h: 'Changes & Availability',
    p: 'Features may be updated over time. We aim to keep queues reliable, but Qalart is provided as-is without guaranteed uninterrupted availability.',
  },
];

const PRIVACY_SECTIONS: ReadonlyArray<{ h: string; p: string }> = [
  {
    h: 'What We Store',
    p: 'Qalart stores your store profile, counters, menu items, guest ticket names and codes, logged expenses, team details and notification preferences needed to run the app.',
  },
  {
    h: 'Local Device Data',
    p: 'Your current session data is kept in the app on this device so the interface updates instantly. Clearing app data resets the demo session and seeded store records.',
  },
  {
    h: 'Team & Guest Details',
    p: 'Team member emails and guest ticket names are only used to display queues and invitations inside your workspace. They are not sold or shared with advertisers.',
  },
  {
    h: 'Notifications',
    p: 'Notification, vibration and sound preferences control in-app alerts. You can turn alerts off at any time from Settings or the Bell sheet.',
  },
  {
    h: 'Contact',
    p: 'For privacy questions about Qalart, contact the team through quantomatter.uk.',
  },
];

const TAB_LABELS: Record<LocaleCode, { page: string; faq: string; terms: string; privacy: string }> = {
  en: { page: 'Help & Legal', faq: 'FAQ', terms: 'Terms', privacy: 'Privacy' },
  ar: { page: 'المساعدة والقانونية', faq: 'الأسئلة', terms: 'الشروط', privacy: 'الخصوصية' },
  fr: { page: 'Aide & Légal', faq: 'FAQ', terms: 'Conditions', privacy: 'Confidentialité' },
  es: { page: 'Ayuda y Legal', faq: 'FAQ', terms: 'Términos', privacy: 'Privacidad' },
  de: { page: 'Hilfe & Rechtliches', faq: 'FAQ', terms: 'AGB', privacy: 'Datenschutz' },
  tr: { page: 'Yardım & Yasal', faq: 'SSS', terms: 'Şartlar', privacy: 'Gizlilik' },
};

/**
 * Exact 1:1 port of `buildLegalSheet` from `qalart-app.html` L3047–3087:
 * full-screen page with Back button, sliding pill tabs (FAQ / Terms / Privacy),
 * smooth auto-height accordions, and Qalart About card.
 */
export function LegalModal({ kind, locale, onClose }: LegalModalProps) {
  const [activeTab, setActiveTab] = useState<LegalKind>(kind);
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const presence = useDelayedPresence(true, 260);
  const labels = TAB_LABELS[locale] ?? TAB_LABELS.en;

  useEffect(() => {
    setActiveTab(kind);
  }, [kind]);

  useLayoutEffect(() => {
    const host = tabsRef.current;
    const thumb = thumbRef.current;
    if (!host || !thumb) return;
    const activeBtn = host.querySelector('.aui-tab.active') as HTMLElement | null;
    if (!activeBtn) return;
    const left = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    if (width > 0) {
      thumb.style.transform = `translateX(${left}px)`;
      thumb.style.width = `${width}px`;
    } else {
      const idx = activeTab === 'faq' ? 0 : activeTab === 'terms' ? 1 : 2;
      thumb.style.width = 'calc((100% - 14px) / 3)';
      thumb.style.left = `calc(3px + ${idx} * ((100% - 6px) / 3))`;
    }
  }, [activeTab]);

  const tabItems: ReadonlyArray<{ id: LegalKind; label: string }> = [
    { id: 'faq', label: labels.faq },
    { id: 'terms', label: labels.terms },
    { id: 'privacy', label: labels.privacy },
  ];

  const dialogLabel =
    activeTab === 'terms'
      ? t(locale, 'legal.termsTitle')
      : activeTab === 'privacy'
        ? t(locale, 'legal.privacyTitle')
        : labels.page;

  return (
    <div
      className={`q-scrim full${presence.shown ? ' open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={dialogLabel}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`q-sheet full${presence.shown ? ' open' : ''}`}>
        <div className="sub-top full-top" data-page="legal">
          <button
            type="button"
            className="icon-btn flat aui-ripple"
            aria-label={t(locale, 'common.back')}
            onClick={onClose}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <h3 className="sub-title">{labels.page}</h3>
          <span className="sub-spacer" />
        </div>

        <div className="aui-tabs legal-tabs" ref={tabsRef} role="tablist">
          <span className="aui-thumb" ref={thumbRef} aria-hidden="true" />
          {tabItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeTab === item.id}
              className={`aui-tab${activeTab === item.id ? ' active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="legal-body" key={activeTab}>
          {activeTab === 'faq' ? (
            FAQS.map((f, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div className="aui-acc" data-open={isOpen ? 'true' : 'false'} key={f.q}>
                  <button
                    type="button"
                    className="aui-acc-btn"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                  >
                    <span>{f.q}</span>
                    <span className="chev">
                      <QIcon name="chevron_down" size={18} />
                    </span>
                  </button>
                  <div className="aui-acc-body">
                    <div className="aui-acc-clip">
                      <div className="aui-acc-in">{f.a}</div>
                    </div>
                  </div>
                </div>
              );
            })
          ) : activeTab === 'terms' ? (
            TERMS_SECTIONS.map((s) => (
              <div className="legal-block" key={s.h}>
                <h4 className="legal-h">{s.h}</h4>
                <p className="legal-p">{s.p}</p>
              </div>
            ))
          ) : (
            PRIVACY_SECTIONS.map((s) => (
              <div className="legal-block" key={s.h}>
                <h4 className="legal-h">{s.h}</h4>
                <p className="legal-p">{s.p}</p>
              </div>
            ))
          )}
        </div>

        <div className="about-card">
          <div className="about-top">
            <span className="row-sq bg-mint">
              <QIcon name="sparkles" size={20} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'app.name')}</span>
              <span className="row-sub">Version 2.0.0</span>
            </span>
          </div>
          <a
            className="about-link"
            href="https://quantomatter.uk"
            target="_blank"
            rel="noopener noreferrer"
          >
            quantomatter.uk <QIcon name="external" size={15} />
          </a>
        </div>
      </div>
    </div>
  );
}
