import { calculate } from './local.js';
const form = document.querySelector('form');
const output = document.querySelector('output');
const token = location.hash.slice(1);
history.replaceState(null, '', '/');
form.onsubmit = async (event) => {
  event.preventDefault();
  const order = Object.fromEntries(new FormData(form));
  for (const name of ['atlas', 'folio', 'trace']) order[name] = Number(order[name]);
  order.account = 'north';
  form.querySelector('button').disabled = true;
  output.textContent = 'Requesting quote…';
  try {
    const quote = await calculate(order, token);
    const usd = (n) => (n / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    output.textContent =
      quote.subtotal === undefined
        ? 'Estimated total ' + usd(quote.total)
        : [
            'Subtotal ' + usd(quote.subtotal),
            'Discount −' + usd(quote.discount),
            'Freight ' + usd(quote.freight),
            'Tax ' + usd(quote.tax),
            'Total ' + usd(quote.total),
          ].join('\n');
  } catch {
    output.textContent =
      'Quote unavailable. Check quantities and reopen the demo link if your session expired.';
  } finally {
    form.querySelector('button').disabled = false;
  }
};
