import {wholesaleQuote} from '../pricing.js';
export async function quote(input){
  return {total:wholesaleQuote({...input,account:'north'}).total};
}
