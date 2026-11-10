/**
 * Calculs panier vente (pur, sans persistance locale).
 * @param {{ qty: number, unitPrice: number }[]} lines
 */
export function computeSaleTotals(lines, discount, vatRate) {
  const subtotal = (lines || []).reduce((acc, l) => acc + l.qty * l.unitPrice, 0);
  const afterDisc = Math.max(0, subtotal - (discount || 0));
  const vatAmt = afterDisc * ((vatRate || 0) / 100);
  const totalTtc = afterDisc + vatAmt;
  return { subtotal, afterDisc, vatAmt, totalTtc };
}
