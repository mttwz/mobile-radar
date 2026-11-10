// Selection controls: region tabs, speed, map layers and the HD toggle.

function makeButton({ text, className, role }) {
  const button = document.createElement('button');
  button.textContent = text;
  if (className) button.className = className;
  if (role) button.setAttribute('role', role);
  return button;
}

export function renderRegionTabs(container, regions, activeId, onSelect) {
  const tabs = regions.map(region => {
    const tab = makeButton({ text: region.label, className: 'tab', role: 'tab' });
    const active = region.id === activeId;
    tab.setAttribute('aria-selected', String(active));
    tab.addEventListener('click', () => { if (!active) onSelect(region.id); });
    return tab;
  });
  container.replaceChildren(...tabs);
  const activeTab = tabs[regions.findIndex(r => r.id === activeId)];
  requestAnimationFrame(() => activeTab?.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
}

export function renderSpeedPicker(container, speeds, activeMs, onSelect) {
  container.replaceChildren(...speeds.map(speed => {
    const option = makeButton({ text: speed.label, role: 'radio' });
    option.setAttribute('aria-checked', String(speed.ms === activeMs));
    option.addEventListener('click', () => onSelect(speed.ms));
    return option;
  }));
}

export function renderLayerPicker(container, layers, enabled, onToggle) {
  container.replaceChildren(...layers.map(layer => {
    const chip = makeButton({ text: layer.label, className: 'chip' });
    chip.setAttribute('aria-pressed', String(Boolean(enabled[layer.key])));
    chip.addEventListener('click', () => onToggle(layer.key));
    return chip;
  }));
}

/** The HD toggle only exists for regions that have an HD product. */
export function renderHdToggle({ group, button }, region, hdOn) {
  group.hidden = !region.hd;
  button.setAttribute('aria-pressed', String(hdOn));
}
