import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MIN_SCREEN_HEIGHT } from '../../lib/screenSize';

const HEIGHT_MESSAGE = 'ow-preview-height';

/**
 * Reports the srcDoc document height to the parent so the iframe can size
 * to its content (never below MIN_SCREEN_HEIGHT) instead of scrolling.
 */
const HEIGHT_REPORT_SCRIPT = `<script>(function(){function report(){var h=Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0);parent.postMessage({type:'${HEIGHT_MESSAGE}',height:h},'*');}window.addEventListener('load',report);if(window.ResizeObserver&&document.body){new ResizeObserver(report).observe(document.body);}setTimeout(report,50);setTimeout(report,300);})();</script>`;

/**
 * Navigation guard: generated previews are inert placeholders, but an
 * unguarded anchor/form navigation inside the opaque-origin srcdoc iframe
 * replaces the document with a blank page. Swallow those navigations.
 */
const NAV_GUARD_SCRIPT = `<script>(function(){document.addEventListener('click',function(e){var t=e.target;var a=t&&t.closest?t.closest('a'):null;if(a)e.preventDefault();},true);document.addEventListener('submit',function(e){e.preventDefault();},true);})();</script>`;

/**
 * While streaming, the injected script marks the newest element with
 * .ow-stage-enter/.ow-stage-target and parks a multiplayer-style cursor on
 * it, so the page looks like it is being built live.
 */
const STAGE_ANIMATION_CSS = `
      @keyframes ow-stage-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
      .ow-stage-enter { animation: ow-stage-in 0.45s ease-out; }
      .ow-stage-target { outline: 2px dashed var(--color-accent-primary, #2563eb); outline-offset: 4px; }
      #ow-cursor { position: fixed; z-index: 2147483647; display: flex; align-items: flex-start; gap: 2px; pointer-events: none; font-family: system-ui, sans-serif; animation: ow-cursor-in 0.3s ease-out, ow-cursor-bob 2.2s ease-in-out 0.3s infinite; }
      #ow-cursor span { background-color: #2563eb; color: #ffffff; font-size: 11px; font-weight: 600; line-height: 1; padding: 3px 7px; border-radius: 0 999px 999px 999px; white-space: nowrap; }
      @keyframes ow-cursor-in { from { opacity: 0; scale: 0.7; } to { opacity: 1; scale: 1; } }
      @keyframes ow-cursor-bob { 0%, 100% { margin-top: 0; } 50% { margin-top: -3px; } }
      @media (prefers-reduced-motion: reduce) {
        .ow-stage-enter, #ow-cursor { animation: none; }
      }
`;

const buildCursorScript = (selector?: string) => `<script>(function(){var t=null;${
  selector
    ? `t=document.querySelector(${JSON.stringify(selector)});`
    : `var sel='h1,h2,h3,h4,h5,h6,p,img,button,a,li,section,header,footer,main,article,figure,blockquote,pre,table,form,nav,ul,ol,div';var found=document.querySelectorAll(sel);t=found.length?found[found.length-1]:null;`
}if(!t){var els=document.body?document.body.children:[];for(var i=els.length-1;i>=0;i--){var el=els[i];if(el.tagName==='STYLE'||el.tagName==='SCRIPT'||el.id==='ow-cursor')continue;t=el;break;}}if(!t)return;if(!/^(P|H[1-6]|LI|A|SPAN)$/.test(t.tagName))t.classList.add('ow-stage-enter');t.classList.add('ow-stage-target');var name=t.tagName.toLowerCase();if(typeof t.className==='string'&&t.className.trim())name+=' .'+t.className.trim().split(/\\s+/)[0];var c=document.createElement('div');c.id='ow-cursor';c.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="white" stroke="black" stroke-width="1.6"><path d="M4 3 L4 19 L8.5 15.2 L11 21 L13.4 20 L10.8 14.2 L16 14.2 Z"/></svg><span></span>';c.querySelector('span').textContent=name;document.body.appendChild(c);var r=t.getBoundingClientRect();c.style.left=Math.max(0,r.left+10)+'px';c.style.top=Math.max(0,r.top+10)+'px';})();</script>`;

export const SandboxedPreview: React.FC<{
  htmlCode: string;
  streaming?: boolean;
  /** Token stylesheet built from DESIGN.md, injected before the fragment. */
  tokenCss?: string;
  /** When set (targeted edits), the live cursor parks on the first match. */
  cursorSelector?: string;
}> = ({ htmlCode, streaming, tokenCss, cursorSelector }) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(MIN_SCREEN_HEIGHT);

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
      html, body { margin: 0; scrollbar-width: none; -ms-overflow-style: none; }
      html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; width: 0; height: 0; }
      body {
        background-color: var(--color-surface, var(--color-bg));
        color: var(--color-text);
        font-family: var(--font-family);
      }
      ${streaming ? STAGE_ANIMATION_CSS : ''}
    </style>
    ${tokenCss ? `<style>${tokenCss}</style>` : ''}
  </head>
  <body>
    ${htmlCode}
    ${NAV_GUARD_SCRIPT}
    ${streaming ? buildCursorScript(cursorSelector) : ''}
    ${HEIGHT_REPORT_SCRIPT}
  </body>
</html>`;
  }, [htmlCode, streaming, tokenCss, cursorSelector]);

  useEffect(() => {
    setHeight(MIN_SCREEN_HEIGHT);
  }, [htmlCode]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as { type?: unknown; height?: unknown } | null;
      if (data?.type !== HEIGHT_MESSAGE) return;
      if (typeof data.height === 'number' && Number.isFinite(data.height)) {
        setHeight(Math.max(MIN_SCREEN_HEIGHT, Math.ceil(data.height)));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return (
    <iframe
      ref={iframeRef}
      title="Screen Preview"
      srcDoc={srcDoc}
      sandbox="allow-scripts"
      className="c-sandbox-preview"
      style={{ height }}
    />
  );
};

export default SandboxedPreview;
