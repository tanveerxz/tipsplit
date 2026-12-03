// UI-only starter: replace these local handlers with authenticated server endpoints.
// Never place API keys, wallet secrets, or signing authority in browser code.
const states = [
  {
    title: 'Configure the operation',
    copy: 'Collect and validate the operator’s intended inputs.',
  },
  {
    title: 'Review exact values',
    copy: 'Show destination, amount, network, fees and a stable reference.',
  },
  {
    title: 'Request explicit approval',
    copy: 'Approval must bind to the exact values that were reviewed.',
  },
  {
    title: 'Track the original operation',
    copy: 'Report confirmed, failed or unknown without creating a replacement.',
  },
];
let current = 0;
const demo = document.querySelector('#demo');
const steps = [...document.querySelectorAll('.panel li')];
function render() {
  const state = states[current];
  demo.querySelector('h3').textContent = state.title;
  demo.querySelector('p:last-child').textContent = state.copy;
  steps.forEach((step, index) => step.classList.toggle('current', index === current));
}
document.querySelectorAll('[data-action]').forEach((button) =>
  button.addEventListener('click', () => {
    current = 0;
    render();
    demo.querySelector('.label').textContent = `${button.dataset.action} · local demonstration`;
  }),
);
document.querySelector('#next').addEventListener('click', () => {
  current = (current + 1) % states.length;
  render();
});
document.querySelector('#reset').addEventListener('click', () => {
  current = 0;
  demo.querySelector('.label').textContent = 'Local UI demonstration';
  render();
});
