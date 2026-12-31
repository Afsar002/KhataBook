# DailyKhata Design System

## Direction
- **Character**: Calm, exact, trustworthy, and effortless to read in a busy shop.
- **World**: Paper ledger & ink — warm stone/off-white paper surfaces in light mode, deep slate-charcoal in dark mode, with crisp hairline rules and restrained emerald/crimson ink for money in and out.
- **Platform**: Native Android & iOS mobile app (`StyleSheet`, `react-native-safe-area-context`, `lucide-react-native`).

## Color Palette

### Light (Warm Paper)
- Background: `#F6F5F2`
- Card: `#FFFFFF`
- Raised / Input (`backgroundElement`): `#EFEDE8`
- Selected (`backgroundSelected`): `#E4E1DA`
- Border (hairline): `#E2DFD7`
- Text Primary: `#18181B`
- Text Secondary: `#52525B`
- Text Muted: `#71717A`

### Dark (Deep Slate)
- Background: `#111210`
- Card: `#191B18`
- Raised / Input (`backgroundElement`): `#232622`
- Selected (`backgroundSelected`): `#2D312C`
- Border (hairline): `#2E322C`
- Text Primary: `#F4F4F0`
- Text Secondary: `#A1A1AA`
- Text Muted: `#71717A`

### Semantic Colors
- Primary / Credit / Income: `#15803D` (light, `#FFFFFF` text) · `#22C55E` (dark, `#0B140E` text)
- Expense / Debit / Danger: `#DC2626` (`#FFFFFF` text) · `#F87171` (dark ink)
- Pending / Warning: `#D97706` (light) · `#FBBF24` (dark)
- Info / Net: `#2563EB` (light) · `#60A5FA` (dark)
- Soft tints (`incomeSoft`, `expenseSoft`, `warningSoft`) for status banners and badges

## Typography
- Family: `Inter` (`Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`)
- Weights: 400 (regular), 500 (medium), 600 (semibold) — hierarchy via size and color, avoiding heavy 700–900 headings
- Numerals: `fontVariant: ['tabular-nums']` on all rupee amounts, balances, dates, times, and counts
- Casing: Sentence case everywhere (no all-caps tracked labels)

## Spacing & Radii
- Spacing: 4px / 8px grid (`2, 4, 8, 16, 24, 32, 48, 64`)
- Radii: `sm: 8`, `input: 12`, `button: 14`, `card: 16`, `chip: 999`
- Elevation: Quiet `1px` borders (`theme.border`) for cards; subtle shadow reserved for floating overlays (FAB, modal dialogs, toasts)

## Touch Targets, Safe Area & Icons
- Minimum tap target: `48px` on primary controls and `44px+` on icon buttons, list rows, calendar cells, and clear buttons
- Safe areas: Handled via `react-native-safe-area-context` (`Screen`, `TabsLayout`, `Fab`, modals)
- Icons: `lucide-react-native` vector icons only (no emojis in UI chrome, labels, or buttons)
- Animation: `180ms`
