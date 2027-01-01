const clean = (text: string | null | undefined): string =>
  (text ?? '').replace(/\s+/g, ' ').trim();

const unique = (values: string[]): string[] => [...new Set(values.filter(Boolean))];

/**
 * Distils the shared facts of already-generated screens (owner/brand name,
 * navigation labels, contact details) into a prompt section, so later
 * screens reuse the same persona instead of inventing a new one per call.
 * Returns null when nothing factual can be extracted.
 */
export const extractSiteContext = (
  htmlScreens: string[],
  designMdContent?: string,
  projectName?: string,
): string | null => {
  const lines: string[] = [];

  const systemName = designMdContent?.match(/^name:\s*(.+)$/m)?.[1];
  if (systemName) lines.push(`- Design system: ${clean(systemName)}`);

  if (projectName?.trim()) {
    lines.push(
      `- Project name: ${clean(projectName)} — this is the name the user gave this website; use it as the brand/studio name unless existing screens below already establish a different brand, in which case keep the established brand`,
    );
  }

  if (typeof DOMParser !== 'undefined') {
    for (const html of htmlScreens) {
      if (!html.trim()) continue;
      const doc = new DOMParser().parseFromString(html, 'text/html');

      // Explicit brand markup names the site; an ordinary page heading
      // ("Contact us") does not, so it is only a last resort.
      const owner =
        clean(
          doc.querySelector(
            'header [class*="brand" i], header [class*="logo" i], nav [class*="brand" i], nav [class*="logo" i]',
          )?.textContent,
        ) || clean(doc.querySelector('h1')?.textContent);
      if (owner) lines.push(`- Site owner/brand: ${owner}`);

      const navLinks = unique([
        ...doc.querySelectorAll('nav a'),
      ].map((a) => clean(a.textContent))).slice(0, 8);
      if (navLinks.length > 0) lines.push(`- Navigation: ${navLinks.join(' · ')}`);

      const emails = unique([
        ...doc.querySelectorAll('a[href^="mailto:"]'),
      ].map((a) => clean(a.getAttribute('href')?.replace(/^mailto:/i, ''))));
      if (emails.length > 0) lines.push(`- Contact email: ${emails.join(', ')}`);

      const phones = unique([
        ...doc.querySelectorAll('a[href^="tel:"]'),
      ].map((a) => clean(a.getAttribute('href')?.replace(/^tel:/i, ''))));
      if (phones.length > 0) lines.push(`- Phone: ${phones.join(', ')}`);

      const footer = clean(doc.querySelector('footer')?.textContent).slice(0, 160);
      if (footer) lines.push(`- Footer: ${footer}`);

      if (lines.length > 1) break;
    }
  }

  if (lines.length === 0) return null;
  return [
    '## Existing site context (reuse exactly — same person/brand, navigation and contact details on every screen; do not invent alternatives)',
    ...lines,
  ].join('\n');
};
