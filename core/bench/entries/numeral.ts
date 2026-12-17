import {arabicToRoman} from '../inputs/it-tools/roman.ts';
export async function numeral(input: {n: number}) {
  return {text:arabicToRoman(input.n)};
}
