import type { Subscription, Transaction } from '../types/finology';

export const isFixedTransaction = (transaction: Transaction): boolean =>
  transaction.type === 'expense'
  && transaction.status === 'completed'
  && transaction.subtitle === 'Pagamento mensal automático'
  && (
    transaction.title.startsWith('Conta recorrente: ')
    || transaction.title.startsWith('Assinatura: ')
  );

export const getSubscriptionPaymentForMonth = (
  transactions: Transaction[],
  serviceName: string,
  year: number,
  month: number
): Transaction | undefined =>
  transactions.find((transaction) => {
    if (
      !isFixedTransaction(transaction)
      || (
        transaction.title !== `Conta recorrente: ${serviceName}`
        && transaction.title !== `Assinatura: ${serviceName}`
      )
    ) return false;

    const date = new Date(transaction.date);
    return Number.isFinite(date.getTime())
      && date.getFullYear() === year
      && date.getMonth() === month;
  });

export const getSubscriptionDueDateForMonth = (
  subscription: Subscription,
  year: number,
  month: number
): string | null => {
  const [dueYear, dueMonth, dueDay] = subscription.nextBillingDate
    .slice(0, 10)
    .split('-')
    .map(Number);
  if (!dueYear || !dueMonth || !dueDay) return null;

  const firstDueDate = new Date(dueYear, dueMonth - 1, dueDay, 12);
  if (
    firstDueDate.getFullYear() !== dueYear
    || firstDueDate.getMonth() !== dueMonth - 1
    || firstDueDate.getDate() !== dueDay
  ) return null;

  const selectedMonthNumber = year * 12 + month;
  const firstDueMonthNumber = dueYear * 12 + dueMonth - 1;
  if (selectedMonthNumber < firstDueMonthNumber) return null;
  if (subscription.billingFrequency === 'anual' && month !== dueMonth - 1) return null;

  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(dueDay, lastDayOfMonth), 12).toISOString();
};
