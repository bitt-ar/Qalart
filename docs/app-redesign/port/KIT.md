# Qalart v3 Foundation Kit API

Scope root: put `className="v3 th-<palette>"` (plus `dk` for dark mode, `dir="rtl" | "ltr"`, `lang={locale}`) on the screen/sheet root. Old non-`.v3` screens never receive `.v3` and are unaffected.

All visible words and aria labels come from props (`t(locale, key)` at the call site). No business logic lives in `src/v3/ui/**` or `src/v3/motion/**`.

## Surface Keys & CSS Tokens
- `SurfaceKey`: `'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g'` (`.k-a`..`.k-g`), plus `'t'` (`.k-t`) for theme-tinted sheets/pages.
- Theme palettes on `.v3`: `th-clay` (default), `th-forest`, `th-ocean`, `th-lavender`, `th-rose`, `th-graphite`, dark modifier `dk`.
- Fluid unit: `--u = min(col-w / 390, usable-h / 800)` where `usable-h = 100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom)`. Centred column caps at `480px` on wide screens.
- Fonts: `'Cairo Variable'` (body, 200–1000) and `'Barlow Condensed'` (`.num`, `.dg`, `.gh`, 600–900).

## UI Components (`@/v3/ui`)

| Component | Key Props | Notes |
|---|---|---|
| `Icon` | `name: IconName`, `filled?: boolean`, `className?` | All 58 icons from `core.js` `I` + 6 filled icons from `FI`. Auto-mirrors `.fl` paths in RTL. |
| `IconButton` | `icon`, `ariaLabel`, `active?`, `hiddenSlot?`, `filled?`, button attrs | `.ib` 44×44 circular button. |
| `Button` | `variant?: 'p'\|'s'\|'d'\|'g'\|'sm'\|'q'\|'gg'\|'gs'`, `icon?`, `children`, button attrs | `.bt`. Scales `.97` on press. |
| `Row` | `icon?`, `leading?`, `title`, `subtitle?`, `end?`, `danger?`, `showChevron?`, `onClick?`, `flipKey?`, `ariaLabel?` | `.rw`. Button when `onClick` passed, div otherwise. |
| `Toggle` | `label`, `subtitle?`, `icon?`, `checked`, `onChange`, `disabled?`, `hapticsEnabled?` | `role="switch"`. Thumb is draggable (RTL-aware) and tappable. |
| `Field` | `label?`, `ariaLabel?`, `placeholder?`, `value?`, `onValueChange?`, `end?`, `codeStyle?`, `ImeInputProps` | Wraps existing Arabic/CJK IME-safe `ImeInput`. |
| `Chips` | `items: { id, label, count? }[]`, `activeId`, `onChange`, `wrap?`, `ariaLabel?` | Sliding pill highlight when single-row. |
| `Segmented` | `items: { id, label }[]`, `activeId`, `onChange`, `ariaLabel?`, `hapticsEnabled?` | Sliding & draggable pill highlight. |
| `Section` | `title`, `end?`, `className?` | `.sec` section heading row. |
| `Stepper` | `value`, `min?`, `max?`, `onChange`, `decreaseLabel`, `increaseLabel`, `disabled?`, `hapticsEnabled?` | Rolling number; hold repeats after 400 ms every 90 ms with tick haptic. |
| `Digits` | `value`, `variant?: 'dg'\|'gh'`, `textureUrl?`, `rolling?`, `sharedId?` | Photo-filled monumental numbers with 420 ms / 40 ms stagger roll. |
| `CountUp` | `value`, `currency?`, `durationMs?`, `maximumFractionDigits?`, `size?: 'default'\|'lg'\|'xl'` | 700 ms ease-out money counter inside `<bdi className="mny">`. |
| `Cut` | `src?`, `alt?`, `plate?`, `sharedId?`, `className?`, `style?` | Cutout image `.cut` (`data-shared` hooks into `PageStack`). |
| `Page` | `title`, `subtitle?`, `colorKey?`, `backLabel?`, `onBack?`, `right?`, `headerImageSrc?`, `headerExtra?`, `footer?`, `children` | `.vw.pg` with `.ph2` header, `.scroll.pb` body, optional `.foot`. |
| `Header` | `left?`, `title`, `subtitle?`, `right?`, `onTitleClick?`, `titleAriaLabel?` | `.hd` top bar with safe-area offset. |
| `Empty` | `title`, `body?`, `imageSrc?`, `action?` | `.emp` empty state. |
| `Pill` | `variant?: 'default'\|'act'\|'ok'\|'wr'`, `icon?`, `children` | `.pi` compact status pill. |
| `ToastHost` | `toast: { id, message, error?, undoLabel?, onUndo?, durationMs? } \| null`, `onDismiss` | Swipe up/sideways to dismiss; draining undo bar. |
| `TabBar` | `items: { id, label, icon }[]`, `activeId`, `onSelect`, `onActiveTap?`, `ariaLabel`, `actionButton?` | Sliding/stretching pill + filled active icon. |
| `PlusMenu` | `open`, `onOpenChange`, `actions: { id, label, icon, colorKey, onSelect }[]`, `buttonAriaLabel`, `menuAriaLabel`, `closeAriaLabel`, `buttonIcon?`, `hapticsEnabled?` | `+` rotates 45°, staggered rise (35 ms), press-slide-release onto action. |
| `Skeleton` | `lines?`, `variant?: 'list'\|'stage'\|'card'` | Page-coloured shimmer placeholders. |
| `PullRefresh` | `onRefresh`, `ariaLabel`, `thresholdPx?`, `hapticsEnabled?`, `children` | Pull wrapper driving 8-arm Qalart logo (`PullRefreshMark`). |
| `PullRefreshMark` | `progress` (0..1), `refreshing?`, `success?`, `size?` | Exact 8-arm SVG from `logos/13-final/motion.svg`. |

## Motion & Gestures (`@/v3/motion`)

| Export | Key Props / Signature | Notes |
|---|---|---|
| `useStageController` | `{ count, initialIndex?, hapticsEnabled?, onIndexChange? }` | Links `Stage` and `ThumbStrip` via ref subscriptions (zero React re-renders during drag). |
| `Stage` | `slides: { key, colorKey, render }[]`, `controller?`, `surfaceRef?`, `exitHint?: { key, reason: 'done'\|'removed'\|'moved' }`, `renderBlendedBackdrop?`, `ariaLabel?`, `hapticsEnabled?` | 1:1 drag, GPU two-layer opacity blend, 1.18× picture parallax, `.88` scale, rubber-band `0.28`, interruptible spring settle (resumes on tap/vertical abort), key-stable list updates, exit ghosts (`done`/`removed`/`moved`), arrow keys (RTL-aware). |
| `ThumbStrip` | `items: { key, label, ariaLabel, image? }[]`, `controller`, `ariaLabel?`, `onHold?` | Two-way linked to `Stage`: thumb scales with progress, drag scrubs stage, long-press triggers `onHold`. |
| `HoldButton` | `label`, `hint`, `onConfirm: () => void \| Promise<unknown>`, `durationMs?` (750), `drainMs?` (180), `endSlot?`, `disabled?`, `hapticsEnabled?` | Drains back on early release / pointer leave / rejected promise (`aria-busy`, `.is-failed`); `Enter`/`Space` confirm immediately. |
| `SwipeRow` | `colorKey?`, `callLabel?`, `removeLabel?`, `callIcon?`, `removeIcon?`, `onCall?`, `onRemove?: () => void \| Promise<unknown>`, `onTap?`, `onHold?`, `threshold?` (96), `flipKey?` | RTL-mirrored, icon pops `1.25×` at 96 px with tick haptic, flick commits, remove collapses gap and unfolds if promise rejects or row remains mounted. |
| `Sheet` | `open`, `onClose`, `ariaLabel`, `colorKey?`, `colored?`, `header?`, `title?`, `footer?`, `children` | No X button. Scroll-to-drag hand-over, `0.28` upward rubber band, `visualViewport` keyboard offset, focus trap, Escape + `registerBackHandler`. |
| `Drawer` | `open`, `onClose`, `ariaLabel`, `children` | Start-side RTL-mirrored drawer, drag anywhere to close, scrim tracks progress, focus trap, Escape + `registerBackHandler`. |
| `DrawerEdgeTrigger` | `onOpen`, `enabled?`, `widthPx?` (22) | Start-edge strip for drag-to-open on root screens. |
| `PageStack` | `pages: { key, render }[]`, `onPop`, `backZoneRatio?` (0.45) | Stable page mounts (`inert` when covered, `display: none` when deeper), 340 ms push / 260 ms pop, `0.3×` parallax beneath, drag-back from start-side 45%, in-tree `.v3` `data-shared` FLIP (uniform scale + live drag-back tracking), guarded single pop on double system back. |
| `useFlip` | `useFlip(containerRef, depsKey, durationMs?)` | Animates `[data-flip]` siblings after filter/order changes. |
| `usePointerDrag` | `{ axis, slop?, xBias?, shouldStart?, onPress?, onStart?, onMove?, onEnd? }` | Shared velocity, slop, axis-lock, pointer-capture, single-rAF core. Always calls `onEnd({ started, cancelled, ... })` after `onPress` so interrupted settles resume. |
| `triggerHaptic` | `triggerHaptic('tick' \| 'commit' \| 'warn', enabled?)` | Calls `navigator.vibrate`, silently no-ops when disabled or unsupported. |
| `spring` helpers | `stepSpring`, `animateSpring`, `VelocityTracker`, `rubberBand`, `shouldCommit`, `resolveCarouselTarget`, `startToEndDelta`, `carouselProgressDelta`, `mixHexColor` | Pure functions with full unit test coverage in `test/v3-motion.test.tsx`. |
