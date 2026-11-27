// Web Awesome Core 3.14.0 (MIT), bundled locally with the application.
// The prebundled entry imports only Tooltip, Popup and their runtime dependencies.
// Do not replace this path with a CDN: the renderer intentionally has no network access.
import '../node_modules/@awesome.me/webawesome/dist-cdn/components/tooltip/tooltip.js';

const targets = [
  {id: 'new-conversation', placement: 'bottom', label: '新对话'},
  {id: 'attach-image', placement: 'top', label: '添加附件'},
  {id: 'toggle-chat', placement: 'bottom', label: '显示或收起对话'}
];

// Set the component's documented tooltip tokens rather than importing a global
// reset/theme. This keeps the app's own typography, colors and dark theme intact.
const tooltipTokens = {
  '--wa-tooltip-background-color': 'var(--text, #20252d)',
  '--wa-tooltip-content-color': 'var(--surface, #fff)',
  '--wa-tooltip-border-color': 'var(--text, #20252d)',
  '--wa-tooltip-border-style': 'solid',
  '--wa-tooltip-border-width': '0px',
  '--wa-tooltip-border-radius': '6px',
  '--wa-tooltip-font-size': '12px',
  '--wa-tooltip-line-height': '1.5',
  '--wa-tooltip-arrow-size': '0px',
  '--max-width': '28ch'
};
const tooltips = [];

// Dismiss the local hint before the workspace's Escape shortcut closes its panel.
// Capture phase also keeps the third-party and application listeners from both
// handling the same keystroke; the next Escape retains the normal app behavior.
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const visible = tooltips.filter(tooltip => tooltip.open);
  if (!visible.length) return;
  for (const tooltip of visible) tooltip.open = false;
  event.preventDefault();
  event.stopPropagation();
}, true);

for (const {id, placement, label} of targets) {
  const button = document.getElementById(id);
  if (!button) continue;
  const tooltip = document.createElement('wa-tooltip');
  tooltip.id = `tooltip-${id}`;
  tooltip.setAttribute('for', id);
  tooltip.setAttribute('placement', placement);
  tooltip.setAttribute('without-arrow', '');
  tooltip.showDelay = 350;
  for (const [name, value] of Object.entries(tooltipTokens)) tooltip.style.setProperty(name, value);
  const syncLabel = () => {
    tooltip.textContent = button.getAttribute('aria-label') || label;
    // Avoid showing both the browser's title and the accessible component.
    if (button.hasAttribute('title')) button.removeAttribute('title');
  };
  syncLabel();
  document.body.append(tooltip);
  tooltips.push(tooltip);
  const observer = new MutationObserver(syncLabel);
  observer.observe(button, {attributes: true, attributeFilter: ['aria-label', 'title']});
  addEventListener('pagehide', () => observer.disconnect(), {once: true});
}
