'use client';

import { getLocaleDirection, t, type LocaleCode } from '@qalart/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { closeFullSheet } from '@/lib/motion';
import { QalartBrandLogo, QIcon } from './QalartArt';

export type LegalKind = 'terms' | 'privacy' | 'faq';

interface LegalModalProps {
  kind: LegalKind;
  locale: LocaleCode;
  onClose: () => void;
}

const FAQS: Record<LocaleCode, ReadonlyArray<{ q: string; a: string }>> = {
  en: [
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
      a: 'When Customer Order-Ahead is enabled in Store settings, guests can add menu items to their pass. Orders appear on the live ticket tray with prices and stock, ready for the counter to prepare.',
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
      a: 'Alerts for team invites, queue calls, and order-ahead updates appear as in-app banners and system notifications. Adjust sound, vibration, and loud alarm preferences anytime in Notification Settings.',
    },
  ],
  ar: [
    {
      q: 'كيف تعمل رموز الطوابير وأرقام التذاكر؟',
      a: 'يحصل كل شباك على رمز طابور قصير مثل QAL-849. ينضم الضيوف عبر مسح رمز QR أو إدخال الرمز، ثم يحصلون على رقم تذكرة مثل #A-042 ينتقل من الانتظار إلى المناداة ثم الجاهزية.',
    },
    {
      q: 'هل يمكنني تشغيل الشباك بمفردي أو مع فريق؟',
      a: 'نعم. تحتسب الشبابيك الفردية ضمن حصة الشباكين وتوفر خط خدمة بسيطاً. أما شبابيك الفريق فتتم مشاركتها عبر رمز طابور الفريق ليتمكن الجميع من المناداة والخدمة من القائمة نفسها.',
    },
    {
      q: 'كيف تعمل بطاقات الطلب المسبق للعملاء؟',
      a: 'عند تفعيل الطلب المسبق في إعدادات المتجر، يمكن للضيوف إضافة أصناف القائمة إلى بطاقتهم. تظهر الطلبات في لوحة التذاكر المباشرة مع الأسعار والمخزون جاهزة للتحضير.',
    },
    {
      q: 'كيف تُحسب المصاريف والتقارير؟',
      a: 'صافي الربح في المحفظة يساوي المبيعات ناقص المصاريف المسجلة للفترة المحددة. يُحسب كل مصروف بضرب الكمية في سعر الوحدة، ويُدمج سجل المبيعات مع المصاريف في السجل.',
    },
    {
      q: 'أين يتم توصيل الطابعة الحرارية 80 ملم؟',
      a: 'تقبل الطابعة عنوان IPv4 محلي ومنفذاً، وعادةً يكون المنفذ 9100 لطابعات ESC/POS. استخدم طباعة تجريبية للتحقق من الاتصال ومراجعة تذييل الإيصال قبل الحفظ.',
    },
    {
      q: 'ماذا يحدث عند أرشفة الطابور؟',
      a: 'تنتقل الطوابير المغلقة والتذاكر السابقة إلى الأرشيف كسجلات للقراءة فقط. يمكنك معاينتها أو عرض رمز QR المؤرشف أو إعادة طباعة الإيصال أو حذف العناصر المحددة بعد التأكيد.',
    },
    {
      q: 'هل تتزامن الإشعارات ودعوات الفريق؟',
      a: 'تظهر تنبيهات دعوات الفريق ومناداة الطوابير وتحديثات الطلب المسبق كإشعارات داخل التطبيق وإشعارات للنظام. يمكنك ضبط الصوت والاهتزاز والمنبّه العالي في أي وقت من إعدادات الإشعارات.',
    },
  ],
  fr: [
    {
      q: 'Comment fonctionnent les codes de file et les numéros de ticket ?',
      a: 'Chaque comptoir reçoit un code court comme QAL-849. Les clients rejoignent en scannant le QR ou en saisissant ce code, puis reçoivent un ticket tel que #A-042 qui passe de En attente à Appelé puis Prêt.',
    },
    {
      q: 'Puis-je gérer un comptoir seul ou en équipe ?',
      a: 'Oui. Les comptoirs solo entrent dans votre quota de 2 comptoirs pour un service simple. Les comptoirs d’équipe sont partagés via un code dédié afin que tous appellent et servent depuis la même liste.',
    },
    {
      q: 'Comment fonctionnent les pass de commande anticipée ?',
      a: 'Lorsque la commande anticipée est activée dans les réglages, les clients peuvent ajouter des articles à leur pass. Les commandes apparaissent en direct avec prix et stock, prêtes à être préparées.',
    },
    {
      q: 'Comment sont calculés les dépenses et les rapports ?',
      a: 'Le bénéfice correspond aux ventes moins les dépenses enregistrées sur la période choisie. Chaque dépense multiplie la quantité par le prix unitaire, et les ventes sont fusionnées avec les dépenses dans l’historique.',
    },
    {
      q: 'Comment connecter l’imprimante thermique 80 mm ?',
      a: 'L’imprimante utilise une adresse IPv4 locale et un port, généralement 9100 pour ESC/POS. Utilisez l’impression de test pour vérifier la connexion et le pied de ticket avant d’enregistrer.',
    },
    {
      q: 'Que se passe-t-il lorsqu’une file est archivée ?',
      a: 'Les files fermées et tickets passés vont dans les Archives en lecture seule. Vous pouvez les consulter, afficher le QR archivé, réimprimer un ticket ou supprimer des éléments après confirmation.',
    },
    {
      q: 'Les notifications et invitations d’équipe sont-elles synchronisées ?',
      a: 'Les alertes d’invitations, d’appels et de commandes anticipées s’affichent en bannières internes et notifications système. Réglez son, vibration et alarme forte à tout moment dans les paramètres.',
    },
  ],
  es: [
    {
      q: '¿Cómo funcionan los códigos de cola y los números de turno?',
      a: 'Cada mostrador tiene un código corto como QAL-849. Los clientes se unen escaneando el QR o escribiendo ese código y reciben un turno como #A-042 que pasa de En espera a Llamado y Listo.',
    },
    {
      q: '¿Puedo operar un mostrador solo o en equipo?',
      a: 'Sí. Los mostradores individuales cuentan en tu límite de 2 mostradores para una atención simple. Los mostradores de equipo se comparten mediante un código para llamar y atender desde la misma lista.',
    },
    {
      q: '¿Cómo funcionan los pases de pedido anticipado?',
      a: 'Con el pedido anticipado activo en ajustes de tienda, los clientes añaden productos a su pase. Los pedidos aparecen en vivo con precios y existencias, listos para preparar en el mostrador.',
    },
    {
      q: '¿Cómo se calculan los gastos e informes?',
      a: 'La ganancia es el total de ventas menos los gastos registrados en el periodo. Cada gasto multiplica cantidad por precio unitario y se combina con las ventas en el historial.',
    },
    {
      q: '¿Dónde se conecta la impresora térmica de 80 mm?',
      a: 'Acepta una dirección IPv4 local y un puerto, normalmente el 9100 para impresoras ESC/POS. Usa la prueba de impresión para confirmar la conexión y el pie del recibo antes de guardar.',
    },
    {
      q: '¿Qué ocurre cuando se archiva una cola?',
      a: 'Las colas cerradas y los turnos pasados pasan a Archivo en modo solo lectura. Puedes revisarlos, ver el QR archivado, reimprimir un recibo o borrar los elementos tras confirmar.',
    },
    {
      q: '¿Se sincronizan las notificaciones y las invitaciones?',
      a: 'Los avisos de invitaciones, llamadas y pedidos anticipados llegan como avisos internos y notificaciones del sistema. Ajusta sonido, vibración y alarma fuerte en Configuración de notificaciones.',
    },
  ],
  de: [
    {
      q: 'Wie funktionieren Warteschlangencodes und Ticketnummern?',
      a: 'Jeder Schalter erhält einen kurzen Code wie QAL-849. Gäste treten per QR-Scan oder Codeeingabe bei und bekommen eine Ticketnummer wie #A-042, die von Wartend zu Aufgerufen und Fertig wechselt.',
    },
    {
      q: 'Kann ich einen Schalter allein oder im Team betreiben?',
      a: 'Ja. Einzelschalter zählen zu Ihrem Kontingent von 2 Schaltern. Team-Schalter werden über einen Teamcode geteilt, sodass alle gemeinsam aus derselben Liste aufrufen und bedienen können.',
    },
    {
      q: 'Wie funktionieren Vorbestell-Pässe für Gäste?',
      a: 'Wenn Vorbestellungen in den Shop-Einstellungen aktiv sind, fügen Gäste Artikel zu ihrem Pass hinzu. Bestellungen erscheinen live mit Preisen und Bestand zur direkten Zubereitung am Schalter.',
    },
    {
      q: 'Wie werden Ausgaben und Berichte berechnet?',
      a: 'Der Gewinn entspricht den Umsätzen abzüglich der erfassten Ausgaben im gewählten Zeitraum. Jede Ausgabe berechnet Menge mal Stückpreis und wird mit den Verkäufen im Verlauf zusammengeführt.',
    },
    {
      q: 'Wie wird der 80-mm-Thermodrucker verbunden?',
      a: 'Der Drucker nutzt eine lokale IPv4-Adresse und einen Port, meist Port 9100 für ESC/POS. Prüfen Sie die Verbindung und den Belegfuß mit einem Testdruck vor dem Speichern.',
    },
    {
      q: 'Was passiert, wenn eine Warteschlange archiviert wird?',
      a: 'Geschlossene Warteschlangen und vergangene Tickets wechseln schreibgeschützt ins Archiv. Sie können sie ansehen, den archivierten QR-Code öffnen, Belege erneut drucken oder Einträge nach Bestätigung löschen.',
    },
    {
      q: 'Werden Benachrichtigungen und Teameinladungen synchronisiert?',
      a: 'Hinweise zu Teameinladungen, Aufrufen und Vorbestellungen erscheinen als In-App-Banner und Systembenachrichtigungen. Ton, Vibration und Alarm können Sie jederzeit in den Einstellungen anpassen.',
    },
  ],
  tr: [
    {
      q: 'Sıra kodları ve bilet numaraları nasıl çalışır?',
      a: 'Her banko QAL-849 gibi kısa bir sıra kodu alır. Misafirler QR kodu taratarak veya bu kodu girerek katılır ve Bekliyor aşamasından Çağrıldı ve Hazır aşamasına ilerleyen #A-042 gibi bir bilet alır.',
    },
    {
      q: 'Bankoyu tek başıma mı yoksa ekiple mi yönetebilirim?',
      a: 'Evet. Tekil bankolar 2 banko kotanıza dahildir ve sade bir hizmet hattı sunar. Ekip bankoları ortak kodla paylaşılır; herkes aynı listeden çağrı yapıp hizmet verebilir.',
    },
    {
      q: 'Müşteri ön sipariş kartları nasıl çalışır?',
      a: 'Mağaza ayarlarında Ön Sipariş açıldığında misafirler kartlarına ürün ekleyebilir. Siparişler fiyat ve stok bilgileriyle canlı bilet tepsisinde görünür ve bankoda hazırlanır.',
    },
    {
      q: 'Giderler ve raporlar nasıl hesaplanır?',
      a: 'Cüzdan kârı, seçili dönemdeki satışlardan kayıtlı giderlerin çıkarılmasıyla bulunur. Her gider Miktar çarpı Birim Fiyat olarak hesaplanır ve satışlarla birlikte geçmiş akışında yer alır.',
    },
    {
      q: '80 mm termal yazıcı nasıl bağlanır?',
      a: 'Yazıcı yerel bir IPv4 adresi ve genellikle ESC/POS yazıcılar için 9100 portunu kullanır. Kaydetmeden önce bağlantıyı ve fiş alt bilgisini doğrulamak için Test Yazdır seçeneğini kullanın.',
    },
    {
      q: 'Bir sıra arşivlendiğinde ne olur?',
      a: 'Kapatılan sıralar ve geçmiş biletler salt okunur olarak Arşiv bölümüne taşınır. İnceleyebilir, arşivlenen QR kodu görebilir, fişi yeniden yazdırabilir veya onaylayarak silebilirsiniz.',
    },
    {
      q: 'Bildirimler ve ekip davetleri senkronize edilir mi?',
      a: 'Ekip davetleri, sıra çağrıları ve ön sipariş güncellemeleri uygulama içi ve sistem bildirimi olarak gelir. Ses, titreşim ve yüksek alarm tercihlerini Bildirim Ayarlarından istediğiniz zaman değiştirin.',
    },
  ],
};

const TERMS_SECTIONS: Record<LocaleCode, ReadonlyArray<{ h: string; p: string }>> = {
  en: [
    {
      h: 'Using Qalart',
      p: 'Qalart provides queue management, guest passes, counter tools, wallet tracking and team collaboration for food and beverage stores. By using the app you agree to operate counters fairly and keep your store details accurate.',
    },
    {
      h: 'Counter Limits',
      p: 'Solo counters are limited by the quota shown in the app. Shared team counters require an active team membership. Codes and passes are intended for your store and its guests only.',
    },
    {
      h: 'Orders',
      p: 'Order-ahead and logged expenses are records you manage inside Qalart. Qalart does not process card payments or hold customer funds; settle payments directly at your counter.',
    },
    {
      h: 'Acceptable Use',
      p: 'Do not attempt to disrupt queues, impersonate other stores, or misuse team invitations. Accounts that abuse the service may have counters or team access limited.',
    },
    {
      h: 'Availability',
      p: 'Features may be updated over time. We aim to keep queues reliable, but Qalart is provided as-is without guaranteed uninterrupted availability.',
    },
  ],
  ar: [
    {
      h: 'استخدام Qalart',
      p: 'يوفر Qalart إدارة الطوابير وبطاقات الضيوف وأدوات الشباك وتتبع المحفظة وتعاون الفريق لمتاجر الأطعمة والمشروبات. باستخدامك التطبيق فإنك توافق على إدارة الشبابيك بعدالة والحفاظ على دقة بيانات متجرك.',
    },
    {
      h: 'حدود الشبابيك',
      p: 'الشبابيك الفردية محدودة بالحصة الموضحة داخل التطبيق. تتطلب شبابيك الفريق المشتركة عضوية نشطة في الفريق. الرموز والبطاقات مخصصة لمتجرك وضيوفه فقط.',
    },
    {
      h: 'الطلبات',
      p: 'الطلبات المسبقة والمصاريف المسجلة هي سجلات تديرها داخل Qalart. لا يعالج التطبيق مدفوعات البطاقات ولا يحتفظ بأموال العملاء؛ تتم تسوية الدفع مباشرةً في الشباك.',
    },
    {
      h: 'الاستخدام المقبول',
      p: 'لا تحاول تعطيل الطوابير أو انتحال صفة متاجر أخرى أو إساءة استخدام دعوات الفريق. قد يتم تقييد الشبابيك أو الوصول إلى الفريق للحسابات المخالفة.',
    },
    {
      h: 'التوفر',
      p: 'قد يتم تحديث الميزات بمرور الوقت. نسعى للحفاظ على موثوقية الطوابير، لكن Qalart يُقدم كما هو دون ضمان توفر مستمر بلا انقطاع.',
    },
  ],
  fr: [
    {
      h: 'Utilisation de Qalart',
      p: 'Qalart propose la gestion de files, les pass clients, les outils de comptoir, le suivi financier et la collaboration d’équipe pour la restauration. En utilisant l’app, vous acceptez de gérer vos files équitablement et de maintenir des informations exactes.',
    },
    {
      h: 'Limites des comptoirs',
      p: 'Les comptoirs solo respectent le quota affiché dans l’app. Les comptoirs partagés exigent une adhésion active à une équipe. Les codes et pass sont réservés à votre établissement et ses clients.',
    },
    {
      h: 'Commandes',
      p: 'Les commandes anticipées et dépenses sont des enregistrements gérés dans Qalart. Qalart ne traite pas les paiements par carte et ne détient aucun fonds client ; encaissez directement au comptoir.',
    },
    {
      h: 'Usage acceptable',
      p: 'N’essayez pas de perturber les files, d’usurper d’autres enseignes ou d’abuser des invitations d’équipe. Les comptes contrevenants peuvent voir leurs accès restreints.',
    },
    {
      h: 'Disponibilité',
      p: 'Les fonctionnalités peuvent évoluer. Nous visons une grande fiabilité, mais Qalart est fourni tel quel sans garantie de disponibilité ininterrompue.',
    },
  ],
  es: [
    {
      h: 'Uso de Qalart',
      p: 'Qalart ofrece gestión de colas, pases de clientes, herramientas de mostrador, control de caja y colaboración en equipo para tiendas de comida y bebida. Al usar la app aceptas operar de forma justa y mantener tus datos al día.',
    },
    {
      h: 'Límites de mostradores',
      p: 'Los mostradores individuales se rigen por el límite indicado en la app. Los mostradores compartidos requieren membresía activa en el equipo. Los códigos y pases son solo para tu tienda y sus clientes.',
    },
    {
      h: 'Pedidos',
      p: 'Los pedidos anticipados y los gastos registrados se gestionan dentro de Qalart. Qalart no procesa pagos con tarjeta ni retiene fondos; cobra directamente en el mostrador.',
    },
    {
      h: 'Uso aceptable',
      p: 'No intentes interrumpir colas, suplantar otras tiendas ni abusar de las invitaciones de equipo. Las cuentas que infrinjan estas normas pueden sufrir restricciones.',
    },
    {
      h: 'Disponibilidad',
      p: 'Las funciones pueden actualizarse con el tiempo. Buscamos mantener el servicio fiable, pero Qalart se ofrece tal cual sin garantía de disponibilidad ininterrumpida.',
    },
  ],
  de: [
    {
      h: 'Nutzung von Qalart',
      p: 'Qalart bietet Warteschlangenverwaltung, Gästepässe, Schalterfunktionen, Kassenübersicht und Teamarbeit für Gastronomiebetriebe. Mit der Nutzung stimmen Sie zu, Schalter fair zu betreiben und Ihre Shop-Daten aktuell zu halten.',
    },
    {
      h: 'Schalterlimits',
      p: 'Einzelschalter unterliegen dem in der App angezeigten Kontingent. Geteilte Team-Schalter erfordern eine aktive Teammitgliedschaft. Codes und Pässe sind nur für Ihr Geschäft und Ihre Gäste bestimmt.',
    },
    {
      h: 'Bestellungen',
      p: 'Vorbestellungen und erfasste Ausgaben werden in Qalart verwaltet. Qalart verarbeitet keine Kartenzahlungen und verwahrt keine Kundengelder; die Zahlung erfolgt direkt am Schalter.',
    },
    {
      h: 'Zulässige Nutzung',
      p: 'Stören Sie keine Warteschlangen, geben Sie sich nicht als andere Geschäfte aus und missbrauchen Sie keine Teameinladungen. Bei Missbrauch können Schalter oder Teamzugänge eingeschränkt werden.',
    },
    {
      h: 'Verfügbarkeit',
      p: 'Funktionen können im Laufe der Zeit aktualisiert werden. Wir bemühen uns um Zuverlässigkeit, Qalart wird jedoch ohne Garantie auf ununterbrochene Verfügbarkeit bereitgestellt.',
    },
  ],
  tr: [
    {
      h: 'Qalart Kullanımı',
      p: 'Qalart, yeme-içme işletmeleri için sıra yönetimi, misafir kartları, banko araçları, cüzdan takibi ve ekip iş birliği sunar. Uygulamayı kullanarak bankoları adil yönetmeyi ve mağaza bilgilerinizi doğru tutmayı kabul edersiniz.',
    },
    {
      h: 'Banko Limitleri',
      p: 'Tekil bankolar uygulamada gösterilen kota ile sınırlıdır. Paylaşılan ekip bankoları aktif bir ekip üyeliği gerektirir. Kodlar ve kartlar yalnızca mağazanız ve misafirleriniz içindir.',
    },
    {
      h: 'Siparişler',
      p: 'Ön siparişler ve kayıtlı giderler Qalart içinde yönettiğiniz kayıtlardır. Qalart kart ödemesi işlemez veya müşteri fonu tutmaz; ödemeleri doğrudan bankonuzda tahsil edin.',
    },
    {
      h: 'Kabul Edilebilir Kullanım',
      p: 'Sıraları bozmaya çalışmayın, başka mağazaları taklit etmeyin veya ekip davetlerini kötüye kullanmayın. Kötüye kullanan hesapların banko veya ekip erişimi kısıtlanabilir.',
    },
    {
      h: 'Kullanılabilirlik',
      p: 'Özellikler zamanla güncellenebilir. Sıraları güvenilir tutmayı amaçlıyoruz ancak Qalart kesintisiz erişim garantisi olmaksızın olduğu gibi sunulur.',
    },
  ],
};

const PRIVACY_SECTIONS: Record<LocaleCode, ReadonlyArray<{ h: string; p: string }>> = {
  en: [
    {
      h: 'What We Store',
      p: 'Qalart stores your store profile, counters, menu items, guest ticket names and codes, logged expenses, team details and notification preferences needed to run the app.',
    },
    {
      h: 'Local Device Data',
      p: 'Recent account data, queue state, and alert preferences are cached on this device so the app stays fast and responsive. Signing out or clearing app data removes this local cache from the device.',
    },
    {
      h: 'Shared Details',
      p: 'Team member emails and guest ticket names are only used to display queues and invitations inside your workspace. They are not sold or shared with advertisers.',
    },
    {
      h: 'Notifications',
      p: 'Notification, vibration, and sound preferences control in-app banners and turn alerts. You can adjust or turn alerts off at any time from Notification Settings.',
    },
    {
      h: 'Contact',
      p: 'For privacy questions about Qalart, contact the team through quantomatter.uk.',
    },
  ],
  ar: [
    {
      h: 'ما نقوم بتخزينه',
      p: 'يخزن Qalart ملف متجرك والشبابيك وأصناف القائمة وأسماء ورموز تذاكر الضيوف والمصاريف المسجلة وتفاصيل الفريق وتفضيلات الإشعارات اللازمة لتشغيل التطبيق.',
    },
    {
      h: 'البيانات المحلية على الجهاز',
      p: 'يتم تخزين بيانات الحساب الحديثة وحالة الطابور وتفضيلات التنبيهات مؤقتاً على هذا الجهاز ليبقى التطبيق سريعاً. يؤدي تسجيل الخروج أو مسح البيانات إلى حذف هذه الذاكرة المؤقتة.',
    },
    {
      h: 'التفاصيل المشتركة',
      p: 'تُستخدم عناوين البريد الإلكتروني لأعضاء الفريق وأسماء تذاكر الضيوف فقط لعرض الطوابير والدعوات داخل مساحة عملك. ولا يتم بيعها أو مشاركتها مع المعلنين.',
    },
    {
      h: 'الإشعارات',
      p: 'تتحكم تفضيلات الإشعارات والاهتزاز والصوت في التنبيهات داخل التطبيق وتنبيهات الدور. يمكنك تعديلها أو إيقافها في أي وقت من إعدادات الإشعارات.',
    },
    {
      h: 'التواصل',
      p: 'للاستفسارات المتعلقة بالخصوصية في Qalart، تواصل مع الفريق عبر quantomatter.uk.',
    },
  ],
  fr: [
    {
      h: 'Ce que nous stockons',
      p: 'Qalart stocke le profil de votre boutique, les comptoirs, le menu, les noms et codes de tickets, les dépenses, les détails de l’équipe et vos préférences de notification nécessaires au fonctionnement.',
    },
    {
      h: 'Données locales de l’appareil',
      p: 'Les données récentes, l’état des files et les préférences d’alerte sont mis en cache sur cet appareil pour plus de rapidité. La déconnexion ou l’effacement des données supprime ce cache.',
    },
    {
      h: 'Données partagées',
      p: 'Les e-mails des membres et les noms des tickets servent uniquement à afficher les files et invitations dans votre espace. Ils ne sont ni vendus ni partagés avec des annonceurs.',
    },
    {
      h: 'Notifications',
      p: 'Les préférences de notification, vibration et son gèrent les bannières internes et alertes de tour. Vous pouvez les modifier ou désactiver à tout moment dans les paramètres.',
    },
    {
      h: 'Contact',
      p: 'Pour toute question sur la confidentialité de Qalart, contactez l’équipe via quantomatter.uk.',
    },
  ],
  es: [
    {
      h: 'Qué almacenamos',
      p: 'Qalart guarda el perfil de tu tienda, mostradores, menú, nombres y códigos de turnos, gastos registrados, datos del equipo y preferencias de notificación necesarias para operar.',
    },
    {
      h: 'Datos locales del dispositivo',
      p: 'Los datos recientes, el estado de la cola y las preferencias de alerta se guardan en caché en este dispositivo para mayor rapidez. Cerrar sesión o borrar datos elimina esta caché.',
    },
    {
      h: 'Datos compartidos',
      p: 'Los correos del equipo y los nombres de los turnos solo se usan para mostrar colas e invitaciones en tu espacio. No se venden ni se comparten con anunciantes.',
    },
    {
      h: 'Notificaciones',
      p: 'Las preferencias de notificación, vibración y sonido controlan los avisos internos y las alertas de turno. Puedes ajustarlas o desactivarlas en cualquier momento.',
    },
    {
      h: 'Contacto',
      p: 'Si tienes dudas de privacidad sobre Qalart, contacta al equipo en quantomatter.uk.',
    },
  ],
  de: [
    {
      h: 'Was wir speichern',
      p: 'Qalart speichert Ihr Shop-Profil, Schalter, Menüartikel, Ticketnamen und -codes, erfasste Ausgaben, Teamdetails und Benachrichtigungseinstellungen für den App-Betrieb.',
    },
    {
      h: 'Lokale Gerätedaten',
      p: 'Aktuelle Kontodaten, Warteschlangenstatus und Alarmeinstellungen werden lokal zwischengespeichert, damit die App schnell bleibt. Abmelden oder Löschen der App-Daten entfernt diesen Cache.',
    },
    {
      h: 'Geteilte Angaben',
      p: 'E-Mail-Adressen von Teammitgliedern und Ticketnamen dienen ausschließlich der Anzeige von Warteschlangen und Einladungen in Ihrem Bereich. Sie werden nicht an Werbetreibende weitergegeben.',
    },
    {
      h: 'Benachrichtigungen',
      p: 'Benachrichtigungs-, Vibrations- und Toneinstellungen steuern In-App-Banner und Aufrufalarme. Sie können sie jederzeit in den Benachrichtigungseinstellungen anpassen oder abschalten.',
    },
    {
      h: 'Kontakt',
      p: 'Bei Fragen zum Datenschutz von Qalart erreichen Sie das Team über quantomatter.uk.',
    },
  ],
  tr: [
    {
      h: 'Neleri Saklıyoruz',
      p: 'Qalart, uygulamayı çalıştırmak için mağaza profilinizi, bankoları, menü ürünlerini, misafir bilet adlarını ve kodlarını, kayıtlı giderleri, ekip bilgilerini ve bildirim tercihlerini saklar.',
    },
    {
      h: 'Yerel Cihaz Verileri',
      p: 'Son hesap verileri, sıra durumu ve uyarı tercihleri uygulamanın hızlı kalması için bu cihazda önbelleğe alınır. Çıkış yapmak veya uygulama verilerini temizlemek bu önbelleği siler.',
    },
    {
      h: 'Paylaşılan Bilgiler',
      p: 'Ekip üyesi e-postaları ve misafir bilet adları yalnızca çalışma alanınızdaki sıraları ve davetleri göstermek için kullanılır. Reklamverenlere satılmaz veya paylaşılmaz.',
    },
    {
      h: 'Bildirimler',
      p: 'Bildirim, titreşim ve ses tercihleri uygulama içi başlıkları ve sıra uyarılarını kontrol eder. İstediğiniz zaman Bildirim Ayarlarından düzenleyebilir veya kapatabilirsiniz.',
    },
    {
      h: 'İletişim',
      p: 'Qalart gizlilik soruları için quantomatter.uk üzerinden ekiple iletişime geçin.',
    },
  ],
};

const TAB_LABELS: Record<LocaleCode, { page: string; faq: string; terms: string; privacy: string }> = {
  en: { page: 'Help', faq: 'FAQ', terms: 'Terms', privacy: 'Privacy' },
  ar: { page: 'المساعدة', faq: 'الأسئلة', terms: 'الشروط', privacy: 'الخصوصية' },
  fr: { page: 'Aide', faq: 'FAQ', terms: 'Conditions', privacy: 'Confidentialité' },
  es: { page: 'Ayuda', faq: 'FAQ', terms: 'Términos', privacy: 'Privacidad' },
  de: { page: 'Hilfe', faq: 'FAQ', terms: 'AGB', privacy: 'Datenschutz' },
  tr: { page: 'Yardım', faq: 'SSS', terms: 'Şartlar', privacy: 'Gizlilik' },
};

/**
 * Exact 1:1 port of `buildLegalSheet` from `qalart-app.html` L3047–3087:
 * full-screen page with Back button, sliding pill tabs (FAQ / Terms / Privacy),
 * smooth auto-height accordions, and Qalart About card.
 */
export function LegalModal({ kind, locale, onClose }: LegalModalProps) {
  const [activeTab, setActiveTab] = useState<LegalKind>(kind);
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);
  const [portalHost, setPortalHost] = useState<Element | null>(() =>
    typeof document !== 'undefined' ? document.querySelector('.q-root') : null,
  );
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const labels = TAB_LABELS[locale] ?? TAB_LABELS.en;
  const faqs = FAQS[locale] ?? FAQS.en;
  const termsSections = TERMS_SECTIONS[locale] ?? TERMS_SECTIONS.en;
  const privacySections = PRIVACY_SECTIONS[locale] ?? PRIVACY_SECTIONS.en;

  const handleClose = useCallback(() => {
    closeFullSheet(scrimRef.current, onClose);
  }, [onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.classList.add('sheet-open');
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const prevBack = win.__QALART_HANDLE_BACK__;
    win.__QALART_HANDLE_BACK__ = () => {
      handleClose();
      return true;
    };
    return () => {
      win.__QALART_HANDLE_BACK__ = prevBack;
      if (!document.querySelector('.q-scrim.open:not([data-legal-modal="true"])')) {
        document.body.classList.remove('sheet-open');
      }
    };
  }, [handleClose]);

  useEffect(() => {
    setActiveTab(kind);
  }, [kind]);

  useLayoutEffect(() => {
    if (!portalHost && typeof document !== 'undefined') {
      const rootEl = document.querySelector('.q-root');
      if (rootEl) setPortalHost(rootEl);
    }
  }, [portalHost]);

  useLayoutEffect(() => {
    const host = tabsRef.current;
    const thumb = thumbRef.current;
    if (!host || !thumb) return;
    const activeBtn = host.querySelector('.aui-tab.active') as HTMLElement | null;
    if (!activeBtn) return;
    const left = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    if (width > 0) {
      thumb.style.left = '0';
      thumb.style.right = 'auto';
      thumb.style.transform = `translateX(${left}px)`;
      thumb.style.width = `${width}px`;
    } else {
      const idx = activeTab === 'faq' ? 0 : activeTab === 'terms' ? 1 : 2;
      const isRtl = getLocaleDirection(locale) === 'rtl';
      thumb.style.transform = 'none';
      thumb.style.width = 'calc((100% - 14px) / 3)';
      if (isRtl) {
        thumb.style.left = 'auto';
        thumb.style.right = `calc(3px + ${idx} * ((100% - 6px) / 3))`;
      } else {
        thumb.style.right = 'auto';
        thumb.style.left = `calc(3px + ${idx} * ((100% - 6px) / 3))`;
      }
    }
  }, [activeTab, locale]);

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

  const modalNode = (
    <div
      ref={scrimRef}
      className="q-scrim full open"
      role="dialog"
      aria-modal="true"
      aria-label={dialogLabel}
      data-legal-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="q-sheet full open">
        <div className="sub-top full-top" data-page="legal">
          <button
            type="button"
            className="icon-btn flat aui-ripple"
            aria-label={t(locale, 'common.back')}
            onClick={handleClose}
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
            faqs.map((f, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div className="aui-acc" data-open={isOpen ? 'true' : 'false'} key={idx}>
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
            termsSections.map((s, idx) => (
              <div className="legal-block" key={idx}>
                <h4 className="legal-h">{s.h}</h4>
                <p className="legal-p">{s.p}</p>
              </div>
            ))
          ) : (
            privacySections.map((s, idx) => (
              <div className="legal-block" key={idx}>
                <h4 className="legal-h">{s.h}</h4>
                <p className="legal-p">{s.p}</p>
              </div>
            ))
          )}
        </div>

        <div className="about-card">
          <div className="about-top">
            <span className="about-app-icon" aria-hidden="true">
              <QalartBrandLogo size={42} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'app.name')}</span>
              <span className="row-sub">{t(locale, 'about.version')}</span>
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

  return portalHost ? createPortal(modalNode, portalHost) : modalNode;
}
