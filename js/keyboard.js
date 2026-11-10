/**
 * Desktop shortcuts: ←/→ step, space plays/pauses, Home/End jump to the first/last loaded frame
 * while the time bar has focus.
 */
export function bindKeyboard({ timeline, onStep, onFirst, onLast, onTogglePlay }) {
  document.addEventListener('keydown', e => {
    if (e.key === ' ' && e.target.closest('button')) return;   // space on a button clicks it
    const onTimeline = e.target === timeline;
    switch (e.key) {
      case 'ArrowLeft': onStep(-1); break;
      case 'ArrowRight': onStep(1); break;
      case ' ': onTogglePlay(); break;
      case 'Home': if (!onTimeline) return; onFirst(); break;
      case 'End': if (!onTimeline) return; onLast(); break;
      default: return;
    }
    e.preventDefault();
  });
}
