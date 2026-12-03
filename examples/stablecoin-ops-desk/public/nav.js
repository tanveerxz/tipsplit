const examplesMenu = document.querySelector('.examples-menu');
const examplesTrigger = document.querySelector('.examples-trigger');
const examplesPanel = document.querySelector('.examples-panel');

function setExamplesOpen(open, returnFocus = false) {
  examplesTrigger.setAttribute('aria-expanded', String(open));
  examplesPanel.hidden = !open;
  if (!open && returnFocus) examplesTrigger.focus();
}

examplesTrigger.addEventListener('click', () => {
  setExamplesOpen(examplesTrigger.getAttribute('aria-expanded') !== 'true');
});
examplesMenu.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !examplesPanel.hidden) {
    event.preventDefault();
    setExamplesOpen(false, true);
  }
  if (event.key === 'ArrowDown' && document.activeElement === examplesTrigger) {
    event.preventDefault();
    setExamplesOpen(true);
    examplesPanel.querySelector('a').focus();
  }
});
examplesPanel.addEventListener('click', (event) => {
  if (event.target.closest('a')) setExamplesOpen(false);
});
document.addEventListener('click', (event) => {
  if (!examplesMenu.contains(event.target)) setExamplesOpen(false);
});
