// Synthetic terms for Paperfield. Only the public benchmark baseline includes these.
const terms={
  north:{contract:'STUDIO_WHOLESALE_2026',rebate:625,freight:[1150,1860,3475],tax:[725,825,0]},
  south:{contract:'BOOKSHOP_TIER_09',rebate:275,freight:[1550,1975,2780],tax:[835,625,0]}
};
export const valid=order=>['atlas','folio','trace'].every(k=>Number.isInteger(order[k])&&order[k]>=0&&order[k]<=250)&&
  order.atlas+order.folio+order.trace>0&&['west','east','export'].includes(order.zone)&&
  ['standard','express'].includes(order.service)&&Object.hasOwn(terms,order.account);
export function wholesaleQuote(order){
  if(!valid(order))throw Error('Invalid order');
  const rule=terms[order.account],index=['west','east','export'].indexOf(order.zone);
  const pieces=order.atlas+order.folio+order.trace;
  const subtotal=order.atlas*3600+order.folio*2400+order.trace*1800;
  const tier=pieces>=80?1425:pieces>=36?915:pieces>=12?425:0;
  const discount=Math.round(subtotal*(tier+rule.rebate)/10000);
  const cartons=Math.ceil((order.atlas*6+order.folio*4+order.trace*3)/80);
  const base=subtotal-discount>=85000&&index!==2?0:rule.freight[index];
  const freight=base+Math.max(0,cartons-1)*470+(order.service==='express'?2290+cartons*320:0);
  const tax=Math.round((subtotal-discount+freight)*rule.tax[index]/10000);
  return {subtotal,discount,freight,tax,total:subtotal-discount+freight+tax,contract:rule.contract,internalRate:rule.rebate};
}
