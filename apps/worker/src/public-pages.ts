const BASE_CSS = `
:root {
  --cream: #FAF7F0;
  --card: #FFFFFF;
  --well: #F3EFE4;
  --line: #E6DFD1;
  --forest: #236B43;
  --forest-deep: #1A5233;
  --mint: #CFEAD9;
  --ink: #1B241E;
  --muted: #556058;
  --danger: #A83226;
  --danger-bg: #FDE6E3;
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--cream);
  color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--forest); text-decoration: none; font-weight: 600; }
a:hover { text-decoration: underline; }
.wrap {
  max-width: 820px;
  margin: 0 auto;
  padding: 28px 20px 64px;
}
header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 20px;
  margin-bottom: 28px;
  border-bottom: 1px solid var(--line);
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  color: var(--ink);
  text-decoration: none;
}
.brand:hover { text-decoration: none; }
.brand-mark {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--forest);
  color: #FFFFFF;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 20px;
  letter-spacing: -0.03em;
}
.brand-name { font-weight: 800; font-size: 19px; line-height: 1.1; }
.brand-sub { font-size: 12.5px; color: var(--muted); font-weight: 600; }
nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
nav a {
  padding: 7px 12px;
  border-radius: 999px;
  font-size: 13.5px;
  color: var(--muted);
  background: transparent;
}
nav a:hover { background: var(--well); color: var(--ink); text-decoration: none; }
nav a.active { background: var(--mint); color: var(--forest-deep); }
.hero {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 22px;
  padding: 28px 26px;
  margin-bottom: 22px;
}
.eyebrow {
  display: inline-block;
  padding: 4px 11px;
  border-radius: 999px;
  background: var(--mint);
  color: var(--forest-deep);
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 12px;
}
h1 {
  margin: 0 0 10px;
  font-size: clamp(24px, 4vw, 32px);
  line-height: 1.2;
  letter-spacing: -0.025em;
  color: var(--ink);
}
.lead {
  margin: 0;
  font-size: 15.5px;
  color: var(--muted);
}
.card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 22px 24px;
  margin-bottom: 16px;
}
h2 {
  margin: 0 0 10px;
  font-size: 18px;
  letter-spacing: -0.015em;
  color: var(--forest-deep);
}
p { margin: 0 0 10px; font-size: 14.5px; color: var(--ink); }
p:last-child { margin-bottom: 0; }
ul, ol { margin: 8px 0 0; padding-left: 20px; }
li { margin-bottom: 7px; font-size: 14.5px; }
li:last-child { margin-bottom: 0; }
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
  margin-top: 16px;
}
.tile {
  display: block;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 18px 20px;
  color: var(--ink);
  transition: border-color 140ms ease, transform 140ms ease;
}
.tile:hover { border-color: var(--forest); transform: translateY(-1px); text-decoration: none; }
.tile strong { display: block; font-size: 15.5px; margin-bottom: 4px; color: var(--forest-deep); }
.tile span { font-size: 13.5px; color: var(--muted); font-weight: 400; }
.callout {
  background: var(--well);
  border-left: 4px solid var(--forest);
  border-radius: 12px;
  padding: 14px 16px;
  margin-top: 12px;
  font-size: 14px;
}
.callout.warn {
  background: var(--danger-bg);
  border-left-color: var(--danger);
  color: var(--danger);
}
table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 10px;
  font-size: 14px;
}
th, td {
  text-align: left;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
  vertical-align: top;
}
th {
  color: var(--muted);
  font-size: 12.5px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: var(--well);
}
.btn {
  display: inline-block;
  padding: 10px 18px;
  border-radius: 999px;
  background: var(--forest);
  color: #FFFFFF;
  font-weight: 700;
  font-size: 14px;
  margin-top: 12px;
}
.btn:hover { background: var(--forest-deep); text-decoration: none; }
footer {
  margin-top: 36px;
  padding-top: 20px;
  border-top: 1px solid var(--line);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: var(--muted);
}
.footer-links { display: flex; flex-wrap: wrap; gap: 14px; }
`;

interface PageSpec {
  title: string;
  description: string;
  activeNav: 'home' | 'privacy' | 'terms' | 'delete' | 'support';
  body: string;
}

function renderHtml(spec: PageSpec): string {
  const nav = (id: PageSpec['activeNav'], href: string, label: string) =>
    `<a href="${href}"${spec.activeNav === id ? ' class="active"' : ''}>${label}</a>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${spec.title}</title>
  <meta name="description" content="${spec.description}" />
  <style>${BASE_CSS}</style>
</head>
<body>
  <div class="wrap">
    <header>
      <a class="brand" href="/">
        <span class="brand-mark" aria-hidden="true">Q</span>
        <span>
          <span class="brand-name">Qalart</span><br />
          <span class="brand-sub">by Quantomatter</span>
        </span>
      </a>
      <nav aria-label="Qalart pages">
        ${nav('home', '/', 'Overview')}
        ${nav('privacy', '/privacy', 'Privacy Policy')}
        ${nav('delete', '/delete-account', 'Delete Account')}
        ${nav('terms', '/terms', 'Terms of Service')}
        ${nav('support', '/support', 'Support')}
      </nav>
    </header>
    <main>
      ${spec.body}
    </main>
    <footer>
      <div>&copy; 2026 Quantomatter &middot; Qalart App</div>
      <div class="footer-links">
        <a href="/privacy">Privacy Policy</a>
        <a href="/delete-account">Delete Account</a>
        <a href="/terms">Terms of Service</a>
        <a href="/support">Support</a>
        <a href="https://quantomatter.uk" rel="noopener noreferrer">Quantomatter</a>
      </div>
    </footer>
  </div>
</body>
</html>`;
}

function homePage(): string {
  return renderHtml({
    title: 'Qalart by Quantomatter — Queues, Orders & Turn Alerts',
    description:
      'Official Qalart portal by Quantomatter. Manage queues, guest passes, order-ahead menus, live TV boards, and store ledgers.',
    activeNav: 'home',
    body: `
      <section class="hero">
        <span class="eyebrow">Qalart App &middot; Quantomatter</span>
        <h1>Queues, orders, and turn alerts in one calm place.</h1>
        <p class="lead">
          Qalart is a queue and counter management app developed by <strong>Quantomatter</strong> for cafés,
          bakeries, clinics, and service counters. Guests join with a QR scan or 6-character code without creating an account.
        </p>
      </section>

      <div class="grid">
        <a class="tile" href="/privacy">
          <strong>Privacy Policy</strong>
          <span>How Qalart and Quantomatter collect, store, and protect your data.</span>
        </a>
        <a class="tile" href="/delete-account">
          <strong>Account &amp; Data Deletion</strong>
          <span>Step-by-step instructions to permanently delete your Qalart account and store data.</span>
        </a>
        <a class="tile" href="/terms">
          <strong>Terms of Service</strong>
          <span>Terms governing the use of the Qalart mobile app and counter tools.</span>
        </a>
        <a class="tile" href="/support">
          <strong>Support &amp; Contact</strong>
          <span>Get help with Qalart counters, thermal printers, TV boards, or your account.</span>
        </a>
      </div>
    `,
  });
}

function deleteAccountPage(): string {
  return renderHtml({
    title: 'Delete Your Qalart Account & Data — Quantomatter',
    description:
      'Instructions for deleting your Qalart account and associated store data, published by Quantomatter.',
    activeNav: 'delete',
    body: `
      <section class="hero">
        <span class="eyebrow">Qalart &middot; Quantomatter Account Deletion</span>
        <h1>Delete your Qalart account and data</h1>
        <p class="lead">
          This page explains how users of the <strong>Qalart</strong> app (developed by <strong>Quantomatter</strong>)
          can permanently delete their operator account and all associated data, either instantly inside the app or by email request.
        </p>
      </section>

      <section class="card">
        <h2>Option 1: Delete your account immediately in the Qalart app</h2>
        <ol>
          <li>Open the <strong>Qalart</strong> app on your Android device while signed in with your Google account.</li>
          <li>Tap the <strong>Menu</strong> button (top-left) and select <strong>Settings</strong>.</li>
          <li>Scroll to the <strong>Account</strong> section and tap <strong>Delete Account</strong>.</li>
          <li>Review the summary and confirm permanent deletion.</li>
        </ol>
        <div class="callout">
          Your Qalart operator account and all associated server data are deleted <strong>immediately and permanently</strong> upon confirmation.
        </div>
      </section>

      <section class="card">
        <h2>Option 2: Request account deletion without opening the app</h2>
        <p>
          If you no longer have the Qalart app installed or cannot access your device, you can request account deletion by emailing the
          <strong>Quantomatter</strong> support team directly:
        </p>
        <ol>
          <li>Send an email to <a href="mailto:support@quantomatter.uk?subject=Qalart%20Account%20Deletion%20Request"><strong>support@quantomatter.uk</strong></a> from the Google email address registered with your Qalart account.</li>
          <li>Include the subject line: <strong>Qalart Account Deletion Request</strong>.</li>
          <li>Include your store name (optional) to help us verify ownership faster.</li>
        </ol>
        <p>
          We verify account ownership and complete permanent deletion within <strong>7 days</strong>, then send you a confirmation email.
        </p>
        <a class="btn" href="mailto:support@quantomatter.uk?subject=Qalart%20Account%20Deletion%20Request">Request deletion by email</a>
      </section>

      <section class="card">
        <h2>Data deleted and retention period</h2>
        <p>
          When your Qalart account is deleted (in-app or by email request), <strong>Quantomatter</strong> permanently removes all data linked to your account:
        </p>
        <table>
          <thead>
            <tr>
              <th>Data category</th>
              <th>Action on account deletion</th>
              <th>Retention period</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Account &amp; authentication record</strong> (Google UID, email, profile)</td>
              <td>Permanently deleted from Qalart servers</td>
              <td>0 days (deleted immediately)</td>
            </tr>
            <tr>
              <td><strong>Store profile &amp; settings</strong> (store name, currency, specialty, theme)</td>
              <td>Permanently deleted</td>
              <td>0 days (deleted immediately)</td>
            </tr>
            <tr>
              <td><strong>Queues, sub-queues &amp; archives</strong> (active and closed queues, ticket history, device bans)</td>
              <td>Permanently deleted</td>
              <td>0 days (deleted immediately)</td>
            </tr>
            <tr>
              <td><strong>Product catalog &amp; photos</strong> (categories, menu items, variants, uploaded item images)</td>
              <td>Permanently deleted from database and object storage</td>
              <td>0 days (deleted immediately)</td>
            </tr>
            <tr>
              <td><strong>Wallet, orders &amp; expenses</strong> (order totals, logged operational burdens, presets, goals)</td>
              <td>Permanently deleted</td>
              <td>0 days (deleted immediately)</td>
            </tr>
            <tr>
              <td><strong>Team memberships &amp; invitations</strong></td>
              <td>Removed from owned/joined teams and pending invitations cancelled</td>
              <td>0 days (deleted immediately)</td>
            </tr>
            <tr>
              <td><strong>Guest tickets (no account)</strong></td>
              <td>Guests do not create accounts; local device cache is cleared via sign-out or uninstalling Qalart</td>
              <td>Closed guest tickets auto-expire and are pruned on a rolling schedule</td>
            </tr>
          </tbody>
        </table>
        <div class="callout warn">
          Account deletion is permanent and cannot be undone. No backup copies of deleted store or personal account data are retained after deletion completes.
        </div>
      </section>

      <section class="card">
        <h2>Contact Quantomatter</h2>
        <p>
          App: <strong>Qalart</strong> &middot; Developer: <strong>Quantomatter</strong><br />
          Support &amp; privacy inquiries: <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a>
        </p>
      </section>
    `,
  });
}

function privacyPolicyPage(): string {
  return renderHtml({
    title: 'Qalart Privacy Policy — Quantomatter',
    description:
      'Privacy Policy for the Qalart mobile application developed by Quantomatter.',
    activeNav: 'privacy',
    body: `
      <section class="hero">
        <span class="eyebrow">Effective Date: April 2026 &middot; Qalart by Quantomatter</span>
        <h1>Privacy Policy</h1>
        <p class="lead">
          This Privacy Policy explains how <strong>Quantomatter</strong> collects, uses, stores, and protects
          information when you use the <strong>Qalart</strong> mobile application, the guest web page, and related services.
        </p>
      </section>

      <section class="card">
        <h2>1. Who We Are</h2>
        <p>
          <strong>Qalart</strong> is developed and operated by <strong>Quantomatter</strong>
          (<a href="https://quantomatter.uk" rel="noopener noreferrer">quantomatter.uk</a>).
          For any privacy question or data request, contact us at
          <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a>.
        </p>
      </section>

      <section class="card">
        <h2>2. Information We Collect</h2>
        <ul>
          <li><strong>Operator Account Information (Google Sign-In):</strong> When you sign in as a store operator using Google, we receive your Firebase User ID, display name, and email address solely to authenticate your workspace and manage team access.</li>
          <li><strong>Guest Usage (No Account Required):</strong> Guests can join queues by QR code or 6-character queue code without creating an account. Guests provide an optional display name for their ticket and an anonymous device identifier used for turn notifications and abuse prevention.</li>
          <li><strong>Guest web page:</strong> A guest who scans a shop QR code with a phone browser, without an account and without installing anything, takes a number on a web page. The web page keeps in this browser a random number for this browser, the name the guest typed, and the current ticket with its key. It uses no account, no cookies and no advertising. Clearing this website data in the browser removes these items.</li>
          <li><strong>Guest web page notifications:</strong> If the guest switches notifications on, the address the browser gives for them is kept with the ticket and deleted when the ticket ends. Notifications are delivered through the push service of the browser maker (for example Google, Apple or Mozilla).</li>
          <li><strong>Guests added by the shop:</strong> When the shop adds a guest who has no phone, the name the shop typed is kept on the ticket, like the name on other tickets.</li>
          <li><strong>Store &amp; Operational Data:</strong> Store profile, queues and sub-queues, menu/catalog items and uploaded product photos, guest orders, logged operational expenses, team member email invitations, and archived records you choose to keep.</li>
          <li><strong>Push Notifications &amp; Preferences:</strong> Firebase Cloud Messaging (FCM) device tokens (when notifications are enabled) and app preferences such as language, currency, theme, sound, and vibration settings.</li>
          <li><strong>Camera &amp; Local Network Permissions:</strong> Camera access is used only when scanning queue QR codes or photographing menu items. Local network access is used only when you connect an 80 mm ESC/POS thermal printer or host a local Wi-Fi Live TV Board.</li>
        </ul>
      </section>

      <section class="card">
        <h2>3. How We Use Information</h2>
        <ul>
          <li>Operate real-time queues, turn alerts, order-ahead trays, and team counter synchronization.</li>
          <li>Calculate store sales, expenses, and profit summaries inside your private operator workspace.</li>
          <li>Deliver turn and team-invitation notifications according to your notification settings.</li>
          <li>Prevent queue spam and enforce counter bans configured by store operators.</li>
        </ul>
      </section>

      <section class="card">
        <h2>4. Data Sharing &amp; Advertising</h2>
        <p>
          <strong>Quantomatter does not sell your personal data and does not share user data with third-party advertisers.</strong>
          Data is processed only by core infrastructure providers required to operate Qalart (such as Google Firebase for authentication/push notifications and Cloudflare for API/database hosting), strictly under encrypted HTTPS connections.
        </p>
      </section>

      <section class="card">
        <h2>5. Local Device Storage</h2>
        <p>
          Recent queue state, store data, and preferences are cached locally on your device so Qalart remains fast and responsive.
          Signing out or clearing app data removes this local cache from the device.
        </p>
      </section>

      <section class="card">
        <h2>6. Data Retention &amp; Account Deletion</h2>
        <p>
          You can permanently delete your Qalart operator account and all associated store data at any time inside the app
          (<strong>Settings &rarr; Account &rarr; Delete Account</strong>) or by emailing
          <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a>.
          Full step-by-step instructions and data deletion details are available on our
          <a href="/delete-account">Account &amp; Data Deletion page</a>.
        </p>
      </section>

      <section class="card">
        <h2>7. Children’s Privacy</h2>
        <p>
          Qalart is a business and counter management tool not directed to children under 13, and we do not knowingly collect personal information from children.
        </p>
      </section>

      <section class="card">
        <h2>8. Contact Us</h2>
        <p>
          If you have any questions about this Privacy Policy or wish to exercise your privacy rights, email
          <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a>.
        </p>
      </section>
    `,
  });
}

function termsPage(): string {
  return renderHtml({
    title: 'Qalart Terms of Service — Quantomatter',
    description: 'Terms of Service for using the Qalart app provided by Quantomatter.',
    activeNav: 'terms',
    body: `
      <section class="hero">
        <span class="eyebrow">Effective Date: April 2026 &middot; Qalart by Quantomatter</span>
        <h1>Terms of Service</h1>
        <p class="lead">
          These Terms govern your use of the <strong>Qalart</strong> mobile application and web services provided by <strong>Quantomatter</strong>.
        </p>
      </section>

      <section class="card">
        <h2>1. Using Qalart</h2>
        <p>
          Qalart provides queue management, guest passes, order-ahead tools, wallet/expense tracking, local TV board display, and team collaboration for cafés, restaurants, and service counters. By using Qalart, you agree to operate counters fairly and keep your store details accurate.
        </p>
      </section>

      <section class="card">
        <h2>2. Counters &amp; Team Access</h2>
        <p>
          Solo counters are subject to the limits shown inside the app. Shared team counters require an active team membership. Queue codes and guest passes are intended solely for your store and its customers.
        </p>
      </section>

      <section class="card">
        <h2>3. Orders &amp; Payments</h2>
        <p>
          Order-ahead items, sales totals, and logged expenses are records you manage inside Qalart. Qalart does not process credit/debit card payments or hold customer funds; settle all customer payments directly at your counter.
        </p>
      </section>

      <section class="card">
        <h2>4. Acceptable Use</h2>
        <p>
          Do not attempt to disrupt queues, spam guest tickets, impersonate other businesses, or misuse team invitations. Quantomatter may restrict or suspend accounts that abuse the service.
        </p>
      </section>

      <section class="card">
        <h2>5. Availability &amp; Updates</h2>
        <p>
          Features may evolve over time. While we aim to keep Qalart reliable and fast, the service is provided &ldquo;as is&rdquo; without guaranteed uninterrupted availability.
        </p>
      </section>

      <section class="card">
        <h2>6. Contact</h2>
        <p>
          Questions regarding these Terms can be directed to <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a>.
        </p>
      </section>
    `,
  });
}

function supportPage(): string {
  return renderHtml({
    title: 'Qalart Support & Contact — Quantomatter',
    description: 'Support and contact information for Qalart by Quantomatter.',
    activeNav: 'support',
    body: `
      <section class="hero">
        <span class="eyebrow">Qalart Support &middot; Quantomatter</span>
        <h1>How can we help?</h1>
        <p class="lead">
          Need assistance with Qalart queues, Live TV Board, 80 mm thermal receipt printing, team invitations, or your account?
        </p>
        <a class="btn" href="mailto:support@quantomatter.uk?subject=Qalart%20Support">Email support@quantomatter.uk</a>
      </section>

      <section class="card">
        <h2>Quick Help</h2>
        <ul>
          <li><strong>Joining a queue:</strong> Guests scan the counter QR code or enter the 6-character queue code without creating an account.</li>
          <li><strong>Thermal printer setup:</strong> Connect an 80 mm ESC/POS printer over your local Wi-Fi using its IPv4 address (typically port 9100) and run Test Print in Store Settings.</li>
          <li><strong>Account deletion:</strong> Delete your account anytime in-app under <strong>Settings &rarr; Account &rarr; Delete Account</strong>, or follow the instructions on our <a href="/delete-account">Account Deletion page</a>.</li>
        </ul>
      </section>

      <section class="card">
        <h2>Direct Contact</h2>
        <p>
          Developer: <strong>Quantomatter</strong><br />
          Support email: <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a><br />
          Website: <a href="https://quantomatter.uk" rel="noopener noreferrer">quantomatter.uk</a>
        </p>
      </section>
    `,
  });
}

export function handlePublicSiteRequest(pathname: string, method: string): Response | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  let html: string | null = null;

  if (normalized === '/' || normalized === '/home') {
    html = homePage();
  } else if (normalized === '/delete-account' || normalized === '/account-deletion') {
    html = deleteAccountPage();
  } else if (normalized === '/privacy' || normalized === '/privacy-policy') {
    html = privacyPolicyPage();
  } else if (normalized === '/terms' || normalized === '/terms-of-service') {
    html = termsPage();
  } else if (normalized === '/support' || normalized === '/contact') {
    html = supportPage();
  }

  if (!html) return null;
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });

  return new Response(method === 'HEAD' ? null : html, { status: 200, headers });
}
