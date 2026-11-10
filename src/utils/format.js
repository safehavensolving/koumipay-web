export function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function formatViews(count) {
  const n = Number(count || 0);
  const shown = n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.0', '')} k` : String(n);
  return `${shown} vue${n > 1 ? 's' : ''}`;
}

/** Date locale AAAA-MM-JJ (jamais toISOString, qui passe en UTC). */
export function toApiDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function foldSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Recherche dans les commandes chargées : numéro, client ou montant (copie de OrderSearchBar mobile). */
export function filterOrders(orders, query) {
  const needle = foldSearchText(query).trim();
  if (!needle) return orders;
  const compact = needle.replace(/[\s-]/g, '');
  const digits = needle.replace(/\D/g, '');
  return orders.filter((order) => {
    const number = foldSearchText(order.order_number).replace(/[\s-]/g, '');
    const customer = foldSearchText(order.customer_name);
    const amounts = [order.subtotal, order.total_amount]
      .map((amount) => String(Math.round(Number(amount ?? 0))))
      .filter((amount) => amount !== '0');
    return (
      (compact && number.includes(compact)) ||
      customer.includes(needle) ||
      (digits.length >= 3 && amounts.some((amount) => amount.startsWith(digits)))
    );
  });
}
