---
name: High-Performance Forge
colors:
  surface: '#f8f9fa'
  surface-dim: '#d9dadb'
  surface-bright: '#f8f9fa'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f3f4f5'
  surface-container: '#edeeef'
  surface-container-high: '#e7e8e9'
  surface-container-highest: '#e1e3e4'
  on-surface: '#191c1d'
  on-surface-variant: '#474832'
  inverse-surface: '#2e3132'
  inverse-on-surface: '#f0f1f2'
  outline: '#78795f'
  outline-variant: '#c9c8ab'
  surface-tint: '#5e6300'
  primary: '#5e6300'
  on-primary: '#ffffff'
  primary-container: '#f5ff00'
  on-primary-container: '#707400'
  inverse-primary: '#c7cf00'
  secondary: '#5d5e61'
  on-secondary: '#ffffff'
  secondary-container: '#e2e2e5'
  on-secondary-container: '#636467'
  tertiary: '#006875'
  on-tertiary: '#ffffff'
  tertiary-container: '#e0faff'
  on-tertiary-container: '#007b8a'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e3ec00'
  primary-fixed-dim: '#c7cf00'
  on-primary-fixed: '#1c1d00'
  on-primary-fixed-variant: '#474a00'
  secondary-fixed: '#e2e2e5'
  secondary-fixed-dim: '#c6c6c9'
  on-secondary-fixed: '#1a1c1e'
  on-secondary-fixed-variant: '#454749'
  tertiary-fixed: '#9cf0ff'
  tertiary-fixed-dim: '#00daf3'
  on-tertiary-fixed: '#001f24'
  on-tertiary-fixed-variant: '#004f58'
  background: '#f8f9fa'
  on-background: '#191c1d'
  surface-variant: '#e1e3e4'
typography:
  display-lg:
    fontFamily: Geist
    fontSize: 48px
    fontWeight: '800'
    lineHeight: '1.1'
    letterSpacing: -0.04em
  headline-lg:
    fontFamily: Geist
    fontSize: 32px
    fontWeight: '700'
    lineHeight: '1.2'
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Geist
    fontSize: 24px
    fontWeight: '700'
    lineHeight: '1.2'
  body-md:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.5'
  label-mono:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1'
    letterSpacing: 0.05em
  stat-lg:
    fontFamily: JetBrains Mono
    fontSize: 18px
    fontWeight: '700'
    lineHeight: '1'
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  unit: 4px
  gutter: 16px
  margin-mobile: 16px
  margin-desktop: 32px
  container-max: 1280px
---

## Brand & Style

The design system is engineered for high-velocity AI content generation, balancing the raw energy of iQOO’s performance DNA with the precision of developer-centric tools. It targets a "Pro" user base—creators and engineers who demand instantaneous feedback and technical transparency.

The visual style is a hybrid of **Modern Minimalism** and **Glassmorphism**, characterized by:
- **Kinetic Energy:** High-contrast color pairings that feel electric.
- **Technical Transparency:** Exposing "under-the-hood" metrics like latency and model status.
- **On-Device Aesthetic:** Using frosted layers and sharp outlines to simulate a premium hardware interface.
- **Agentic Presence:** UI elements that feel alive, using glow effects and rhythmic pulses to indicate active AI computation.

## Colors

The palette is anchored by the high-visibility **iQOO Yellow**, used exclusively for primary actions, progress indicators, and active states to signal peak performance. 

- **Primary (Yellow):** Used for "Generate," "Publish," and active toggles.
- **Surface & Backgrounds:** A clean, multi-layered approach using pure White for cards and Light Grey for the workspace backdrop.
- **Accent (Deep Slate):** Provides the "Pro" grounding for typography and header structures, ensuring the yellow remains legible and impactful.
- **System Status:** 
  - **Cyan:** Dedicated to cloud-sync and data-stream indicators.
  - **Success Green:** Specifically for active AI agent status.
  - **Alert Red:** Reserved for high-risk PR alerts and token depletion warnings.

## Typography

This design system utilizes a dual-font strategy to separate content from telemetry.

- **Primary Sans (Geist):** Used for all interface labels, headings, and body copy. Its geometric precision feels technical yet accessible. Headings should utilize tight tracking and heavy weights to evoke a "Performance" vibe.
- **Technical Mono (JetBrains Mono):** Used for all "Agentic" readouts, including model names (e.g., `gpt-4o`, `whisper-v3`), latency timings (`24ms`), and memory footprint metrics. 

All technical labels should be uppercase to reinforce the "instrument cluster" aesthetic of the dashboard.

## Layout & Spacing

The layout follows a **Fluid Grid** model with a high-density information architecture. 

- **Dashboard Layout:** Utilizes a sidebar for global navigation and a secondary "Telemetry Panel" on the right for AI performance metrics.
- **Spacing Rhythm:** Based on a 4px baseline grid. Components use generous internal padding (16px or 24px) but tight external margins (8px) to maximize the "On-Device" dashboard feel.
- **Breakpoints:** 
  - **Mobile (<768px):** Single column. Telemetry panels move to a bottom-sheet interaction.
  - **Tablet (768px - 1024px):** Two-column fluid grid.
  - **Desktop (>1024px):** Fixed 12-column grid within a 1280px container, centered.

## Elevation & Depth

Visual hierarchy is managed through **Glassmorphism** and **Tonal Stacking** rather than traditional soft shadows.

- **Base Layer:** Solid `#F8F9FA`.
- **Component Layer:** Solid White cards with a 1px `#E0E0E0` border.
- **Overlay/Status Layer:** Glassmorphic panels with `backdrop-filter: blur(12px)` and a semi-transparent `rgba(255, 255, 255, 0.7)` fill.
- **Glow Effects:** Active agents or primary buttons use a subtle `0px 0px 12px` outer glow in the Primary Yellow or Semantic Green to indicate "Energy" and "Activity."
- **Borders:** All interactive containers must have a crisp 1px border. For active states, this border transitions to the Primary Yellow.

## Shapes

The shape language is **Soft (0.25rem)**, moving away from overly rounded or playful aesthetics to maintain a professional "Tech-Spec" look.

- **Buttons & Inputs:** 4px (0.25rem) corner radius.
- **Cards & Modal Containers:** 8px (0.5rem) corner radius.
- **Status Pills:** Fully rounded (pill-shaped) to distinguish them as non-interactive status markers.

## Components

- **Primary Buttons:** High-contrast `#F5FF00` fill with `#1A1C1E` text. On hover, apply a subtle yellow glow.
- **Agent Indicators:** A specialized component featuring the model name in `label-mono`, accompanied by a rhythmic "pulsing" green dot to signify active computation.
- **Performance Cards:** Glassmorphic backgrounds with a 1px border. These contain monospaced data visualizations and line charts for AI token usage.
- **Input Fields:** Minimalist design with a 1px bottom border that transforms into a full 1px box shadow on focus, utilizing the primary yellow.
- **Status Chips:** Small, monospaced labels with background tints corresponding to their semantic meaning (e.g., a faint cyan background for "Syncing").
- **Telemetric List:** High-density lists used for activity logs, featuring timestamped entries in monospaced font.