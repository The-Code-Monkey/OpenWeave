/**
 * Deterministic DESIGN.md preview: parses front matter and renders a
 * standardized design-system board (colours, type, spacing, shapes,
 * motion, components). This is host-generated markup, never AI output —
 * the accepted DESIGN.md is simply poured into a fixed template.
 */

import { parseFlowEntries, stripYamlComment } from './designDocument';

export interface DesignTokenEntry {
  name: string;
  value: string;
}

export interface DesignTypeEntry {
  name: string;
  family: string;
  size: string;
  weight: string;
  line: string;
}

export interface DesignMotionEntry {
  name: string;
  duration: string;
  delay: string;
  timing: string;
}

export interface ParsedDesign {
  name: string;
  description: string;
  colors: DesignTokenEntry[];
  typography: DesignTypeEntry[];
  spacing: DesignTokenEntry[];
  rounded: DesignTokenEntry[];
  motion: DesignMotionEntry[];
}

const unquote = (value: string): string => {
  const trimmed = value.trim();
  return trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
    ? trimmed.slice(1, -1)
    : trimmed;
};

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const parseDesignFrontmatter = (content: string): ParsedDesign => {
  const parsed: ParsedDesign = {
    name: 'Design System',
    description: '',
    colors: [],
    typography: [],
    spacing: [],
    rounded: [],
    motion: [],
  };
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const open = lines.findIndex((l) => l.trim() !== '');
  if (open < 0 || lines[open].trim() !== '---') return parsed;
  const close = lines.findIndex((l, i) => i > open && l.trim() === '---');
  if (close < 0) return parsed;

  let section = '';
  let typeEntry: DesignTypeEntry | null = null;
  let motionEntry: DesignMotionEntry | null = null;

  const flushType = () => {
    if (typeEntry) parsed.typography.push(typeEntry);
    typeEntry = null;
  };
  const flushMotion = () => {
    if (motionEntry) parsed.motion.push(motionEntry);
    motionEntry = null;
  };

  for (const line of lines.slice(open + 1, close)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const indent = line.length - line.trimStart().length;
    const match = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (!match) continue;
    const [, key, rawValue] = match;
    const value = unquote(stripYamlComment(rawValue));

    if (indent === 0) {
      flushType();
      flushMotion();
      section = key;
      if (key === 'name' && value) parsed.name = value;
      if (key === 'description') parsed.description = value;
      // Single-line flow mapping: `colors: {primary: "#111111"}`.
      if (value.startsWith('{')) {
        for (const [flowKey, flowValue] of parseFlowEntries(rawValue)) {
          const decoded = unquote(stripYamlComment(flowValue));
          if (!decoded) continue;
          if (section === 'colors') parsed.colors.push({ name: flowKey, value: decoded });
          else if (section === 'spacing') parsed.spacing.push({ name: flowKey, value: decoded });
          else if (section === 'rounded') parsed.rounded.push({ name: flowKey, value: decoded });
        }
      }
      continue;
    }
    if (section === 'colors' || section === 'spacing' || section === 'rounded') {
      // Token sections take scalar children at any indent: the validator
      // accepts any consistent child indentation, not just two spaces.
      const list =
        section === 'colors'
          ? parsed.colors
          : section === 'spacing'
            ? parsed.spacing
            : parsed.rounded;
      list.push({ name: key, value });
      continue;
    }
    if (indent === 2) {
      flushType();
      flushMotion();
      if (section === 'colors') parsed.colors.push({ name: key, value });
      else if (section === 'spacing') parsed.spacing.push({ name: key, value });
      else if (section === 'rounded') parsed.rounded.push({ name: key, value });
      else if (section === 'typography') {
        typeEntry = { name: key, family: '', size: '', weight: '', line: '' };
      } else if (section === 'motion') {
        motionEntry = { name: key, duration: '', delay: '', timing: '' };
      }
      continue;
    }
    if (indent !== 4) continue;
    if (section === 'typography' && typeEntry) {
      if (key === 'fontFamily') typeEntry.family = value;
      else if (key === 'fontSize') typeEntry.size = value;
      else if (key === 'fontWeight') typeEntry.weight = value;
      else if (key === 'lineHeight') typeEntry.line = value;
    } else if (section === 'motion' && motionEntry) {
      if (key === 'duration') motionEntry.duration = value;
      else if (key === 'delay') motionEntry.delay = value;
      else if (key === 'timingFunction') motionEntry.timing = value;
    }
  }
  flushType();
  flushMotion();
  return parsed;
};

const DESIGN_PREVIEW_CSS = `
  .ds-root{font-family:var(--font-stack);color:var(--color-on-surface);background:var(--color-surface);padding:var(--spacing-xl);}
  .ds-eyebrow{font-size:var(--type-label-md-size);font-weight:var(--type-label-md-weight);line-height:var(--type-label-md-line);letter-spacing:.14em;text-transform:uppercase;color:var(--color-primary);margin:0 0 var(--spacing-sm);}
  .ds-title{font-family:var(--font-stack);font-size:var(--type-headline-lg-size);font-weight:var(--type-headline-lg-weight);line-height:var(--type-headline-lg-line);margin:0 0 var(--spacing-sm);}
  .ds-description{font-size:var(--type-body-lg-size);line-height:var(--type-body-lg-line);color:var(--color-secondary);margin:0;max-width:62ch;}
  .ds-section{margin-top:var(--spacing-xl);border-top:1px solid var(--color-tertiary);padding-top:var(--spacing-lg);}
  .ds-heading{font-size:var(--type-headline-md-size);font-weight:var(--type-headline-md-weight);line-height:var(--type-headline-md-line);margin:0 0 var(--spacing-md);}
  .ds-swatches{display:flex;flex-wrap:wrap;gap:var(--spacing-md);}
  .ds-swatch{width:150px;}
  .ds-chip{display:block;height:72px;border:1px solid var(--color-tertiary);border-radius:var(--radius-md);}
  .ds-swatch-name{display:block;margin-top:var(--spacing-xs);font-weight:700;font-size:var(--type-label-md-size);}
  .ds-swatch-value{display:block;font-size:var(--type-label-md-size);color:var(--color-secondary);text-transform:uppercase;}
  .ds-type-row{padding:var(--spacing-md) 0;border-bottom:1px solid var(--color-tertiary);}
  .ds-type-sample{display:block;color:var(--color-on-surface);overflow-wrap:anywhere;}
  .ds-type-meta{display:block;margin-top:var(--spacing-xs);font-size:var(--type-label-md-size);color:var(--color-secondary);}
  .ds-bar-row{display:flex;align-items:center;gap:var(--spacing-md);margin-bottom:var(--spacing-sm);}
  .ds-bar{height:14px;background:var(--color-primary);border-radius:var(--radius-sm);}
  .ds-token-name{font-size:var(--type-label-md-size);font-weight:700;}
  .ds-token-value{font-size:var(--type-label-md-size);color:var(--color-secondary);}
  .ds-shapes{display:flex;flex-wrap:wrap;gap:var(--spacing-md);}
  .ds-shape{width:96px;height:64px;border:2px solid var(--color-primary);background:var(--color-surface);}
  .ds-chip-row{display:flex;flex-wrap:wrap;gap:var(--spacing-sm);}
  .ds-motion-chip{border:1px solid var(--color-tertiary);border-radius:999px;padding:var(--spacing-xs) var(--spacing-md);font-size:var(--type-label-md-size);}
  .ds-components{display:flex;flex-wrap:wrap;gap:var(--spacing-md);align-items:flex-start;}
`;

export const buildDesignPreviewHtml = (content: string): string => {
  const design = parseDesignFrontmatter(content);
  const colorSwatches = design.colors
    .map(
      (c) =>
        `<div class="ds-swatch"><span class="ds-chip" style="background:${escapeHtml(c.value)}"></span><span class="ds-swatch-name">${escapeHtml(c.name)} — ${escapeHtml(c.value)}</span></div>`,
    )
    .join('');
  const typeRows = design.typography
    .map(
      (t) =>
        `<div class="ds-type-row"><span class="ds-type-sample" style="font-family:${escapeHtml(t.family)};font-size:${escapeHtml(t.size)};font-weight:${escapeHtml(t.weight)};line-height:${escapeHtml(t.line)}">${escapeHtml(t.family)}</span><span class="ds-type-meta">${escapeHtml(t.name)} · ${escapeHtml(t.family)} · ${escapeHtml(t.size)} / ${escapeHtml(t.weight)} / ${escapeHtml(t.line)}</span></div>`,
    )
    .join('');
  const spacingRows = design.spacing
    .map(
      (s) =>
        `<div class="ds-bar-row"><span class="ds-bar" style="width:${escapeHtml(s.value)}"></span><span class="ds-token-name">${escapeHtml(s.name)} — ${escapeHtml(s.value)}</span></div>`,
    )
    .join('');
  const shapes = design.rounded
    .map(
      (r) =>
        `<div><div class="ds-shape" style="border-radius:${escapeHtml(r.value)}"></div><span class="ds-token-name">${escapeHtml(r.name)}</span> <span class="ds-token-value">${escapeHtml(r.value)}</span></div>`,
    )
    .join('');
  const motionChips = design.motion
    .map(
      (m) =>
        `<span class="ds-motion-chip">${escapeHtml(m.name)} · ${escapeHtml(m.duration)} · ${escapeHtml(m.timing)}</span>`,
    )
    .join('');

  return `<style>${DESIGN_PREVIEW_CSS}</style>
<div class="ds-root">
  <p class="ds-eyebrow">Design System</p>
  <h1 class="ds-title">${escapeHtml(design.name)}</h1>
  ${design.description ? `<p class="ds-description">${escapeHtml(design.description)}</p>` : ''}
  ${colorSwatches ? `<section class="ds-section"><h2 class="ds-heading">Colors</h2><div class="ds-swatches">${colorSwatches}</div></section>` : ''}
  ${typeRows ? `<section class="ds-section"><h2 class="ds-heading">Typography</h2>${typeRows}</section>` : ''}
  ${spacingRows ? `<section class="ds-section"><h2 class="ds-heading">Spacing</h2>${spacingRows}</section>` : ''}
  ${shapes ? `<section class="ds-section"><h2 class="ds-heading">Shapes</h2><div class="ds-shapes">${shapes}</div></section>` : ''}
  ${motionChips ? `<section class="ds-section"><h2 class="ds-heading">Motion</h2><div class="ds-chip-row">${motionChips}</div></section>` : ''}
  <section class="ds-section"><h2 class="ds-heading">Components</h2><div class="ds-components"><button type="button" class="button-primary">Button primary</button><button type="button" class="button-secondary">Button secondary</button><div class="card"><strong>Card</strong><p>Card content sample.</p></div><input class="input-default" readonly value="Input default" /></div></section>
</div>`;
};
