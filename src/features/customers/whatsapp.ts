import { formatQuantity, type SaleUnit } from "@/features/catalog/measurement";
import { formatCurrencyAmount } from "@/features/currency/conversion";
import { formatMoney } from "@/lib/money";

export function debtWhatsappUrl(input: {
  balance: number;
  currency: string;
  customerName: string;
  description: string;
  dueDate: string;
  phone: string;
}) {
  const phone = input.phone.replace(/\D/g, "");
  const dueDate = new Intl.DateTimeFormat("es-VE", { dateStyle: "long" }).format(new Date(`${input.dueDate}T12:00:00`));
  const amount = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(input.balance);
  const currencyLabels: Record<string, string> = { EUR: "€", USD: "$", VES: "Bs" };
  const currency = currencyLabels[input.currency.toUpperCase()] ?? input.currency.toUpperCase();
  const message = `Hola ${input.customerName}, te recordamos que tienes un saldo pendiente de ${amount} ${currency} por ${input.description}, con vencimiento el ${dueDate}.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function invoiceWhatsappUrl(input: {
  businessName: string;
  currency: string;
  customerName: string;
  date: string;
  items: Array<{ name: string; quantity: number; sale_unit?: SaleUnit; subtotal: number }>;
  paymentMethod: string;
  phone: string;
  saleNumber: number;
  total: number;
  equivalents?: Array<{ currency: string; amount: number }>;
  cashPayments?: Array<{ method: string; received: number; change: number; currency: string }>;
}) {
  const phone = input.phone.replace(/\D/g, "");
  const money = (amount: number) =>
    new Intl.NumberFormat("es-VE", {
      style: "currency",
      currency: input.currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount);
  const items = input.items
    .map((item) => `• ${formatQuantity(item.quantity, item.sale_unit)} × ${item.name}: ${money(item.subtotal)}`)
    .join("\n");
  const equivalents = input.equivalents?.map((item) => `Equivalente: ${new Intl.NumberFormat("es-VE", { style: "currency", currency: item.currency, maximumFractionDigits: 2 }).format(item.amount)}`) ?? [];
  const message = [
    `*${input.businessName}*`,
    `Factura V-${String(input.saleNumber).padStart(6, "0")}`,
    `Fecha: ${input.date}`,
    `Cliente: ${input.customerName}`,
    "",
    items,
    "",
    `*Total: ${money(input.total)}*`,
    ...equivalents,
    `Método de pago: ${input.paymentMethod}`,
    ...(input.cashPayments ?? []).map((payment) => {
      const formatCash = (amount: number) =>
        payment.currency === input.currency ? formatMoney(amount, payment.currency) : formatCurrencyAmount(amount, payment.currency);
      return `${payment.method}: recibido ${formatCash(payment.received)} · vuelto ${formatCash(payment.change)}`;
    }),
    "",
    "Gracias por su compra.",
  ].join("\n");
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
