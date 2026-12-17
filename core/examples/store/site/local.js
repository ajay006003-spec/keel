import { wholesaleQuote } from '../pricing.js';
export async function calculate(order) { return wholesaleQuote(order); }
