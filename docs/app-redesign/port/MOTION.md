# Qalart v3: how things move

The prototype redraws the screen after most taps, so many things jump. In the app they must move. The owner's words: "some things have no transition and are flat; you must find them; some things must be dragged with the finger".

## Laws
1. **The finger is the clock.** During a drag the element tracks the pointer 1:1, from the first frame after a 6 to 8 px slop, with no CSS transition on it.
2. **Release has weight.** Settle with a spring that starts at the finger's velocity. Decide by position OR velocity: past 35% of the way, or faster than 0.5 px/ms in that direction.
3. **Always interruptible.** Grabbing something while it settles picks it up where it is. Nothing blocks input while it animates; no `busy` flags that eat taps longer than 120 ms.
4. **Ends give, then resist.** Past a limit, move at about 0.28 of the finger and spring back.
5. **Nothing appears or disappears.** It comes from somewhere and goes somewhere: a sheet from below, a page from the reading direction's end, a removed row collapses and its neighbours close the gap.
6. **Things stay the same object.** The number and picture you tapped are the ones that travel to the next page.
7. **Direction is meaning.** Forward comes from the end side, back from the start side. Mirrored in Arabic.
8. **Only `transform` and `opacity` move**, plus the registered colour `--b`. No animated blur, shadow, width, top or height, except row collapse (FLIP the neighbours instead of animating layout where possible). Read layout once at gesture start, never in `pointermove`. Write in one `requestAnimationFrame`.
9. **Haptics mark facts, not touches.** Light tick when crossing a threshold or changing the centred guest; medium when an action is committed; warning pattern for errors. Never on plain taps. Respect the vibration setting.
10. **Reduced motion**: replace travel with a 120 ms fade. Dragging still follows the finger. Every action still works.

## Timing
| Token | Value | Use |
|---|---|---|
| `--e-out` | `cubic-bezier(.2,.9,.25,1)` | arriving |
| `--e-in` | `cubic-bezier(.6,0,.9,.4)` | leaving |
| press | 120 ms, scale .97 | every tappable surface, on pointer down, not on click |
| page | 340 ms in, 260 ms back | push and pop |
| sheet | spring stiffness 380, damping 36 | open, close, settle |
| snap | spring stiffness 420, damping 38 | rows, carousel, toggles |
| digits | 420 ms, 40 ms stagger per digit | rolling numbers |
| count | 700 ms, ease-out | money and totals |

## Shop
| What | In the prototype | In the app |
|---|---|---|
| **Stage** (guest carousel) | swipes; colour flips at the half-way point | Colour blends continuously with scroll progress between the two guests. The big digits travel 1x, the picture 1.18x (depth), picture scale 1 to .88 as it leaves. Name and buttons fade by distance. Tick when a new guest is centred. Resist at both ends. |
| **Thumbnail strip** | jumps to the selected thumb | Linked both ways to the stage: scrubbing the strip moves the stage, moving the stage slides the strip. Selected thumb grows with progress, not by a class flip. Finger drag with momentum, mouse drag, tap, press and hold for options. |
| **Hold to deliver** | fills in 750 ms, resets on release | Fill follows time; on early release it drains back from where it was in 180 ms and the hint shakes once. Light tick at start, medium at commit. Sliding the finger off cancels. |
| **After deliver** | picture flies away, next one redraws | Picture leaves in an arc towards the start, digits drop and fade, the next guest scales up from .88 in the same movement, colour blends. Served count in the toast rolls. |
| **Call** | jump | Digits of the called number roll into place; the bell swings; the label changes by a vertical cross-slide. If another guest was being served, the two swap places visibly. |
| **Call timer, late state** | text swap | Timer digits roll. When late, the pill changes colour by fill, and "move to end" slides out from behind it. |
| **Move to end** | flies out | Picture shrinks along the strip to the last thumb, the strip scrolls there and back. |
| **Queue rows (list view)** | follow the finger, then snap | Action colour revealed under the row deepens with distance; its icon pops (1 to 1.25) at the 96 px threshold with a tick. Flick works. Remove: row leaves, gap closes, undo toast if the app offers undo. Call: row springs back and rises to the top. |
| **Queue chips** | redraw | Selected fill slides between chips. Changing queue slides the stage content sideways in the chip's direction. |
| **Search** | replaces the header | The search icon expands into the field; results filter with FLIP (rows glide to their new places). |
| **Pause / resume** | redraw | The stage drains of colour (saturation layer by opacity), picture sinks 8 px; resume reverses it. |
| **Refresh** | button only | Pull down on any scrolling list or on the stage background. The eight arms of the logo light up with pull distance, spin while loading, and the last arm shoots out on success. Keep the refresh button where it exists. |
| **Plus button** | opens a sheet | Plus rotates 45 degrees into a close mark; actions rise from the button with 35 ms stagger; finger can slide from the button to an action and release on it. |
| **Tab bar** | black pill jumps | The pill slides and stretches between tabs; icon fills as the pill arrives. Content enters from the side of the new tab, 24 px, with fade. Scroll position of each tab is kept. Tapping the active tab scrolls it to the top. |
| **Drawer** | slides, drag to close | Also drag to open from the start edge on root screens. Scrim follows progress. |
| **Page push / back** | 70 px slide | Shared elements: ticket number and picture travel into the order page header, product picture into the product page, queue card into its queue. Back can be dragged from the start side, the page under it moves at 0.3 speed and brightens. System back plays the same animation. |
| **Order page** | static list | Lines arrive with 25 ms stagger once. Accepting a change request: removed lines collapse, added lines unfold, changed quantities roll, total counts. |
| **Order tray / menu** | redraw | Adding: the picture hops from the tile into its tray line, quantity rolls, total counts. Hold plus or minus to repeat (after 400 ms, every 90 ms, tick each). Swipe a tray line away to delete it. |
| **Stepper everywhere** | text swap | Number rolls up when increasing, down when decreasing. |
| **Store grid** | redraw | Category change glides (FLIP). Press and hold enters selection: tiles settle to .96 and check marks pop. Editor opens from the tile's picture. |
| **Picture picker** | before / after pictures | A divider dragged by the finger across before and after. Card colour change floods from the tapped swatch. |
| **Reports** | static bars | Bars grow from the baseline with 30 ms stagger on first view only; donut sweeps; amounts count. Drag a finger across the hourly bars to read each hour: the bar lifts, value follows, tick per bar. Period change morphs the same bars. |
| **Goal** | static ring | Ring fills to the value. Passing the goal plays the existing celebration once. |
| **Archive, blocked devices, expenses** | rows vanish | Swipe to delete with the same row component; selection mode as in the store. |
| **Toggles, segments** | jump | Thumb can be dragged; the segment highlight slides and can be dragged. |
| **TV preview, poster sizes** | redraw | New number rolls on the board. Changing A4 / A5 / tent morphs the paper outline. |
| **Theme colour, dark mode** | instant | Colour spreads as a circle from the tapped swatch (existing `triggerThemeWave`). |

## Guest
| What | In the prototype | In the app |
|---|---|---|
| **Ticket bands** | tap opens | The band grows into the pass: number and colour travel. New ticket unrolls from the top. Swipe where the app already has it. |
| **People ahead** | dots redrawn | When the line moves, the front dot walks off, the others step forward, your number rolls. |
| **Progress steps** | class flip | The line fills to the next step. |
| **It is your turn** | reveal animation | Keep and refine: colour floods from the number, digits pop one by one, picture drops in, sound and vibration start together. "On my way" confirms with a check that draws itself. |
| **Join** | sheet | Code boxes fill with a small pop; wrong code shakes once with an error haptic and keeps the text. Joining: the button shows progress, then the ticket is torn off and becomes the pass. |
| **Scanner** | looping line | Corners breathe; on success they snap onto the code and it flies into the sheet. |
| **Menu before joining** | redraw | Same as the order tray. The bottom bar slides up when the first item is added. |
| **Leaving** | screen swap | The pass drops and fades, the band collapses. |

## Everywhere
| What | In the app |
|---|---|
| **Sheets** | Follow the finger from anywhere on the sheet when its content is at the top; scrolling hands over to dragging in one gesture. Scrim follows. Upward pull resists. Moves with the keyboard, never jumps. |
| **Onboarding** | Four pages dragged by the finger, digits and picture at different speeds, the page dots stretch with progress. |
| **Sign-in** | Swipe the background to change the business; it also changes by itself. Errors shake once, no layout jump. |
| **Guided tour** | The light moves and reshapes from one target to the next; swipe goes forward and back. |
| **Toasts** | Drop in, can be swiped away upward or sideways, undo shows remaining time as a draining line. |
| **Offline and error banners** | Push content down smoothly, never cover it. |
| **Loading** | Shapes of the coming content in the page's colour, cross-fading to it. No lone spinner on an empty page. |
| **Mouse** | Everything draggable by finger is draggable by mouse too. |
| **App start** | Splash mark (arms light up, the last one steps out) hands over to the first screen without a white flash. |

If you find something that still jumps and is not in these tables, fix it in the same spirit and list it in your report.
