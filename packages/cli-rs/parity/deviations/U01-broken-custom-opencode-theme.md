# U01: a broken custom fallback theme falls back to the built-in one

**TypeScript.** A custom theme file named `umba` or `opencode` replaces that built-in theme
(`packages/tui/src/theme/index.ts:42-52`), and `umba` is the theme every failed theme falls back to. When the
custom `umba` is malformed, that fallback fails too: the `selected` memo rethrows for `umba`
(`packages/tui/src/context/theme.tsx:298-308`), so the TUI stops. For example, `setCustomThemes({ umba: { base:
{} } })` makes `parseTheme(allThemes().umba)` throw `Invalid theme: umba value is an invalid value`.

**Rust.** `ThemeState` (`crates/ui/src/theme/state.rs`) shows the failed theme's error toast as for any broken
theme, then loads the built-in `umba` theme and logs `custom theme umba: <message>; using the built-in umba
theme`. This holds whether the broken custom `umba` was selected or was the fallback of another theme (a broken
custom theme, or `system` without a terminal palette). A broken custom `opencode` also falls back to the
built-in `umba` theme.

**Reason.** Defects the TypeScript client shares are fixed in Rust and recorded as deviations. A broken theme file should not stop the client.
