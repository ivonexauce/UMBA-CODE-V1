//! Shared 5x5 UMBA CODE wordmark geometry for About, Connect, the splash, the New
//! Session egg (native and wasm), the pin board, and the lodger.
//!
//! Everything is expressed in the logo's 234x42 unit space, laid out on the
//! 78x14 pitch grid (3 logo units per pitch cell, 5 bands of 6 logo units for
//! the five glyph rows at grid rows 2..11). Each glyph is a 5x5 bitmap over
//! column widths [2,1,1,1,2] pitch cells ([6,3,3,3,6] logo units) and 2 pitch
//! rows (6 logo units).
//!
//! Glyph indices: 0=U 1=M 2=B 3=A 4=space 5=C 6=O 7=D 8=E.
//! The wordmark is spelled TARGET = [U, M, B, A, space, C, O, D E] across
//! non-uniform slot x starts SLOT_X, ending at x=234 (the final "E" ends at
//! 234, matching the existing 234x42 stage).

#![allow(dead_code)]

/// The eight letters that spell `UMBA CODE`, as glyph indices into `GLYPHS`.
pub const TARGET: [u8; 8] = [0, 1, 2, 3, 5, 6, 7, 8];
/// Each letter's slot x start in logo units (non-uniform: the gap between A
/// and C is wider than between the other letters).
pub const SLOT_X: [f32; 8] = [0.0, 27.0, 54.0, 81.0, 132.0, 159.0, 186.0, 213.0];
/// Each letter's bottom-centre pivot x in logo units (`lodger` poses).
pub const LETTER_CX: [f32; 8] = [10.5, 37.5, 64.5, 91.5, 142.5, 169.5, 196.5, 223.5];

/// Logical pitch-grid dimensions (cells), each cell is 3 logo units.
pub const COLS: f32 = 78.0;
pub const ROWS: f32 = 14.0;

/// Pin level for each glyph index: `2` for U M B A, `3` for C O D E, `0` for
/// space (no pins). `pins/draw.rs` reserves level 1 for counter shading.
pub const GLYPH_LEVEL: [u8; 9] = [2, 2, 2, 2, 0, 3, 3, 3, 3];

/// Each glyph's rects `(x, y, w, h, counter)` in logo units, relative to its
/// slot origin, merged into shared-edge rectangles. `counter` marks a counter's
/// lower half (drawn weak). Padded to 8 rects per glyph with zero-size rects
/// (which draw nothing); index by glyph index 0..8.
#[allow(clippy::type_complexity)]
pub const GLYPH_RECTS: [[(f32, f32, f32, f32, bool); 8]; 9] = [
    // 0 U
    [(0.0, 6.0, 6.0, 24.0, false), (15.0, 6.0, 6.0, 24.0, false), (6.0, 30.0, 9.0, 6.0, false),
      (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false),
      (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false)],
    // 1 M
    [(0.0, 6.0, 6.0, 6.0, false), (15.0, 6.0, 6.0, 6.0, false), (0.0, 12.0, 9.0, 6.0, false),
      (12.0, 12.0, 9.0, 6.0, false), (0.0, 18.0, 6.0, 18.0, false), (9.0, 18.0, 3.0, 6.0, false),
      (15.0, 18.0, 6.0, 18.0, false), (0.0, 0.0, 0.0, 0.0, false)],
    // 2 B
    [(0.0, 6.0, 15.0, 6.0, false), (0.0, 12.0, 6.0, 6.0, false), (15.0, 12.0, 6.0, 6.0, false),
      (0.0, 18.0, 15.0, 6.0, false), (0.0, 24.0, 6.0, 6.0, false), (15.0, 24.0, 6.0, 6.0, false),
      (0.0, 30.0, 15.0, 6.0, false), (0.0, 0.0, 0.0, 0.0, false)],
    // 3 A
    [(6.0, 6.0, 9.0, 6.0, false), (0.0, 12.0, 6.0, 6.0, false), (15.0, 12.0, 6.0, 6.0, false),
      (0.0, 18.0, 21.0, 6.0, false), (0.0, 24.0, 6.0, 12.0, false), (15.0, 24.0, 6.0, 12.0, false),
      (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false)],
    // 4 space
    [(0.0, 0.0, 0.0, 0.0, false); 8],
    // 5 C
    [(6.0, 6.0, 15.0, 6.0, false), (0.0, 12.0, 6.0, 18.0, false), (6.0, 30.0, 15.0, 6.0, false),
      (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false),
      (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false)],
    // 6 O
    [(6.0, 6.0, 9.0, 6.0, false), (0.0, 12.0, 6.0, 18.0, false), (15.0, 12.0, 6.0, 18.0, false),
      (6.0, 30.0, 9.0, 6.0, false), (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false),
      (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false)],
    // 7 D
    [(0.0, 6.0, 15.0, 6.0, false), (0.0, 12.0, 6.0, 18.0, false), (15.0, 12.0, 6.0, 18.0, false),
      (0.0, 30.0, 15.0, 6.0, false), (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false),
      (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false)],
    // 8 E
    [(0.0, 6.0, 21.0, 6.0, false), (0.0, 12.0, 6.0, 6.0, false), (0.0, 18.0, 15.0, 6.0, false),
      (0.0, 24.0, 6.0, 6.0, false), (0.0, 30.0, 21.0, 6.0, false), (0.0, 0.0, 0.0, 0.0, false),
      (0.0, 0.0, 0.0, 0.0, false), (0.0, 0.0, 0.0, 0.0, false)],
];

/// Each glyph's outline as SVG path `d` attributes, in logo units and already
/// offset by its slot x start, in `TARGET` order (U M B A C O D E).
/// Matches `GLYPH_RECTS` vertex-for-vertex so splash outlines and the pin
/// board overlap with zero sub-pixel shift.
pub const WORDMARK_PATHS: [&str; 8] = [
    "M15 6 H21 ZM15 12 V6 ZM15 18 V12 ZM15 24 V18 ZM15 30 V24 ZM21 6 V12 ZM21 12 V18 ZM21 18 V24 ZM21 24 V30 ZM21 30 H15 ZM0 6 H6 ZM0 12 V6 ZM0 18 V12 ZM0 24 V18 ZM0 30 V24 ZM6 6 V12 ZM6 12 V18 ZM6 18 V24 ZM6 24 V30 ZM6 30 H0 ZM6 30 H9 ZM6 36 V30 ZM9 30 H12 ZM9 36 H6 ZM12 30 H15 ZM12 36 H9 ZM15 30 V36 ZM15 36 H12 Z",
    "M39 12 H42 ZM39 18 V12 ZM42 6 H48 ZM42 12 V6 ZM42 18 H39 ZM42 24 V18 ZM42 30 V24 ZM42 36 V30 ZM48 6 V12 ZM48 12 V18 ZM48 18 V24 ZM48 24 V30 ZM48 30 V36 ZM48 36 H42 ZM27 6 H33 ZM27 12 V6 ZM27 18 V12 ZM27 24 V18 ZM27 30 V24 ZM27 36 V30 ZM33 6 V12 ZM33 12 H36 ZM33 18 V24 ZM33 24 V30 ZM33 30 V36 ZM33 36 H27 ZM36 12 V18 ZM36 18 H33 ZM36 18 H39 ZM36 24 V18 ZM39 18 V24 ZM39 24 H36 Z",
    "M54 6 H60 ZM54 12 V6 ZM54 18 V12 ZM54 24 V18 ZM54 30 V24 ZM54 36 V30 ZM60 6 H63 ZM60 12 V18 ZM60 18 H63 ZM60 24 V30 ZM60 30 H63 ZM60 36 H54 ZM63 6 H66 ZM63 12 H60 ZM63 18 H66 ZM63 24 H60 ZM63 30 H66 ZM63 36 H60 ZM66 6 H69 ZM66 12 H63 ZM66 18 H69 ZM66 24 H63 ZM66 30 H69 ZM66 36 H63 ZM69 6 V12 ZM69 12 H66 ZM69 18 V24 ZM69 24 H66 ZM69 30 V36 ZM69 36 H66 ZM69 24 H75 ZM69 30 V24 ZM75 24 V30 ZM75 30 H69 ZM69 12 H75 ZM69 18 V12 ZM75 12 V18 ZM75 18 H69 Z",
    "M87 6 H90 ZM87 12 V6 ZM90 6 H93 ZM90 12 H87 ZM93 6 H96 ZM93 12 H90 ZM96 6 V12 ZM96 12 H93 ZM81 12 H87 ZM81 18 V12 ZM81 24 V18 ZM81 30 V24 ZM81 36 V30 ZM87 12 V18 ZM87 18 H90 ZM87 24 V30 ZM87 30 V36 ZM87 36 H81 ZM90 18 H93 ZM90 24 H87 ZM93 18 H96 ZM93 24 H90 ZM96 12 H102 ZM96 18 V12 ZM96 24 H93 ZM96 30 V24 ZM96 36 V30 ZM102 12 V18 ZM102 18 V24 ZM102 24 V30 ZM102 30 V36 ZM102 36 H96 Z",
    "M138 6 H141 ZM138 12 V6 ZM141 6 H144 ZM141 12 H138 ZM144 6 H147 ZM144 12 H141 ZM147 6 H153 ZM147 12 H144 ZM153 6 V12 ZM153 12 H147 ZM138 30 H141 ZM138 36 V30 ZM141 30 H144 ZM141 36 H138 ZM144 30 H147 ZM144 36 H141 ZM147 30 H153 ZM147 36 H144 ZM153 30 V36 ZM153 36 H147 ZM132 12 H138 ZM132 18 V12 ZM132 24 V18 ZM132 30 V24 ZM138 12 V18 ZM138 18 V24 ZM138 24 V30 ZM138 30 H132 Z",
    "M165 6 H168 ZM165 12 V6 ZM168 6 H171 ZM168 12 H165 ZM171 6 H174 ZM171 12 H168 ZM174 6 V12 ZM174 12 H171 ZM174 12 H180 ZM174 18 V12 ZM174 24 V18 ZM174 30 V24 ZM180 12 V18 ZM180 18 V24 ZM180 24 V30 ZM180 30 H174 ZM165 30 H168 ZM165 36 V30 ZM168 30 H171 ZM168 36 H165 ZM171 30 H174 ZM171 36 H168 ZM174 30 V36 ZM174 36 H171 ZM159 12 H165 ZM159 18 V12 ZM159 24 V18 ZM159 30 V24 ZM165 12 V18 ZM165 18 V24 ZM165 24 V30 ZM165 30 H159 Z",
    "M186 6 H192 ZM186 12 V6 ZM186 18 V12 ZM186 24 V18 ZM186 30 V24 ZM186 36 V30 ZM192 6 H195 ZM192 12 V18 ZM192 18 V24 ZM192 24 V30 ZM192 30 H195 ZM192 36 H186 ZM195 6 H198 ZM195 12 H192 ZM195 30 H198 ZM195 36 H192 ZM198 6 H201 ZM198 12 H195 ZM198 30 H201 ZM198 36 H195 ZM201 6 V12 ZM201 12 H198 ZM201 30 V36 ZM201 36 H198 ZM201 12 H207 ZM201 18 V12 ZM201 24 V18 ZM201 30 V24 ZM207 12 V18 ZM207 18 V24 ZM207 24 V30 ZM207 30 H201 Z",
    "M213 6 H219 ZM213 12 V6 ZM213 18 V12 ZM213 24 V18 ZM213 30 V24 ZM213 36 V30 ZM219 6 H222 ZM219 12 V18 ZM219 18 H222 ZM219 24 V30 ZM219 30 H222 ZM219 36 H213 ZM222 6 H225 ZM222 12 H219 ZM222 18 H225 ZM222 24 H219 ZM222 30 H225 ZM222 36 H219 ZM225 6 H228 ZM225 12 H222 ZM225 18 H228 ZM225 24 H222 ZM225 30 H228 ZM225 36 H222 ZM228 6 H234 ZM228 12 H225 ZM228 18 V24 ZM228 24 H225 ZM228 30 H234 ZM228 36 H225 ZM234 6 V12 ZM234 12 H228 ZM234 30 V36 ZM234 36 H228 Z",
];

/// The wordmark as a 78x14 pin grid: `2` = U M B A, `3` = C O D E, `.` = empty.
/// Level 1 is reserved for counter shading in `pins/draw.rs`.
pub const GRID: [&str; 14] = [
    "..............................................................................",
    "..............................................................................",
    "22...22..22...22..22222......222..............33333....333....33333....3333333",
    "22...22..22...22..22222......222..............33333....333....33333....3333333",
    "22...22..222.222..22...22..22...22..........33.......33...33..33...33..33.....",
    "22...22..222.222..22...22..22...22..........33.......33...33..33...33..33.....",
    "22...22..22.2.22..22222....2222222..........33.......33...33..33...33..33333..",
    "22...22..22.2.22..22222....2222222..........33.......33...33..33...33..33333..",
    "22...22..22...22..22...22..22...22..........33.......33...33..33...33..33.....",
    "22...22..22...22..22...22..22...22..........33.......33...33..33...33..33.....",
    "..222....22...22..22222....22...22............33333....333....33333....3333333",
    "..222....22...22..22222....22...22............33333....333....33333....3333333",
    "..............................................................................",
    "..............................................................................",
];

/// Each letter's name, indexed by glyph index (`letters_string`).
pub const GLYPH_NAMES: [char; 9] = ['U', 'M', 'B', 'A', ' ', 'C', 'O', 'D', 'E'];

/// The logo's stage dimensions in logo units.
pub const LOGO_W: f32 = 234.0;
pub const LOGO_H: f32 = 42.0;
