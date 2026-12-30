import React, { useMemo } from 'react';

export const SandboxedPreview: React.FC<{ htmlCode: string }> = ({ htmlCode }) => {
  // The sandbox's opaque origin isolates the preview from the host but does
  // not by itself block outbound requests. The CSP keeps model-generated
  // fragments local-only: no network connections or external assets, with
  // only inline styles/scripts and data: images/fonts allowed.
  const srcDoc = useMemo(() => {
    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:;"
    />
    <style>
      :root {
        --color-bg: #ffffff;
        --color-bg-surface: #ffffff;
        --color-bg-canvas: #f8fafc;
        --color-bg-surface-elevated: #f1f5f9;
        --color-text: #0f172a;
        --color-text-primary: #0f172a;
        --color-text-secondary: #475569;
        --color-primary: #2563eb;
        --color-accent-primary: #2563eb;
        --color-border: #e2e8f0;
        --font-family: system-ui, sans-serif;
        --spacing-md: 16px;
        --radius-md: 8px;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: var(--spacing-md);
        background-color: var(--color-bg);
        color: var(--color-text);
        font-family: var(--font-family);
      }
    </style>
  </head>
  <body>
    ${htmlCode}
  </body>
</html>`;
  }, [htmlCode]);

  return (
    <iframe
      title="Screen Preview"
      srcDoc={srcDoc}
      sandbox="allow-scripts"
      className="c-sandbox-preview"
    />
  );
};

export default SandboxedPreview;
