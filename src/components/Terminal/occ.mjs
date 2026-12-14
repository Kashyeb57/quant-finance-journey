// Option contract symbol (OCC: SPY261214P00706000) in words, or null for a stock symbol.
const OCC = /^([A-Z]{1,6})(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function contract(asset) {
  const m = OCC.exec(asset || '');
  if (!m) return null;
  const call = m[5] === 'C', strike = Number(m[6]) / 1000;
  return { sym: m[1], call, strike, label: `${m[1]} ${strike} ${call ? 'Call' : 'Put'} · ${MONTHS[Number(m[3]) - 1]} ${Number(m[4])}` };
}
