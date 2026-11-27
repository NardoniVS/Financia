import React, { useState } from 'react';
import {
  CalendarDays,
  Utensils,
  Briefcase,
  ShoppingBag,
  TrendingUp,
  Car,
  HeartPulse,
  Receipt,
} from 'lucide-react';
import { useFinology } from '../../context/FinologyContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { Transaction } from '../../types/finology';
import { getSubscriptionDueDateForMonth, getSubscriptionPaymentForMonth, isFixedTransaction } from '../../utils/subscriptions';

const getCategoryIcon = (category: string) => {
  switch (category) {
    case 'Alimentação':
      return { icon: Utensils, bg: 'bg-orange-100 text-orange-600 dark:bg-orange-950/60 dark:text-orange-400' };
    case 'Trabalho / Salário':
      return { icon: Briefcase, bg: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400' };
    case 'Lazer & Compras':
      return { icon: ShoppingBag, bg: 'bg-purple-100 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400' };
    case 'Investimentos':
      return { icon: TrendingUp, bg: 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400' };
    case 'Transporte':
      return { icon: Car, bg: 'bg-cyan-100 text-cyan-600 dark:bg-cyan-950/60 dark:text-cyan-400' };
    case 'Saúde':
      return { icon: HeartPulse, bg: 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400' };
    default:
      return { icon: Receipt, bg: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' };
  }
};

const isAfterToday = (value: string) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const today = new Date();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
    > new Date(today.getFullYear(), today.getMonth(), today.getDate());
};

const getCurrentMonthValue = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

export const TransactionsList: React.FC<{ limit?: number }> = ({ limit = 5 }) => {
  const { transactions, subscriptions, privacyMode, updateTransaction, deleteTransaction } = useFinology();
  const [selectedMonthValue, setSelectedMonthValue] = useState(getCurrentMonthValue);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const now = new Date();
  const [selectedYear, selectedMonthNumber] = selectedMonthValue.split('-').map(Number);
  const selectedMonth = new Date(selectedYear, selectedMonthNumber - 1, 1);
  const isCurrentMonth = selectedMonth.getFullYear() === now.getFullYear()
    && selectedMonth.getMonth() === now.getMonth();
  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(selectedMonth);
  const monthTransactions = transactions.filter((tx) => {
    const transactionDate = new Date(tx.date);
    const isInSelectedMonth = Number.isFinite(transactionDate.getTime())
      && transactionDate.getFullYear() === selectedMonth.getFullYear()
      && transactionDate.getMonth() === selectedMonth.getMonth();
    return isInSelectedMonth || (isCurrentMonth && isAfterToday(tx.date));
  });

  const pendingSubscriptions = subscriptions.flatMap((subscription) => {
    if (subscription.status !== 'active') return [];
    const selectedMonthDueDate = getSubscriptionDueDateForMonth(
      subscription,
      selectedMonth.getFullYear(),
      selectedMonth.getMonth()
    );
    const [firstDueYear, firstDueMonth] = subscription.nextBillingDate.slice(0, 7).split('-').map(Number);
    const firstDueDate = firstDueMonth
      ? getSubscriptionDueDateForMonth(subscription, firstDueYear, firstDueMonth - 1)
      : null;
    const dueDate = selectedMonthDueDate ?? (
      isCurrentMonth && firstDueDate && isAfterToday(firstDueDate)
        ? firstDueDate
        : null
    );
    const dueDateValue = dueDate ? new Date(dueDate) : null;
    if (
      !dueDate
      || !dueDateValue
      || Number.isNaN(dueDateValue.getTime())
      || getSubscriptionPaymentForMonth(
        transactions,
        subscription.serviceName,
        dueDateValue.getFullYear(),
        dueDateValue.getMonth()
      )
    ) return [];

    return [{
      transaction: {
        id: `pending-${subscription.id}-${dueDateValue.getFullYear()}-${dueDateValue.getMonth() + 1}`,
        title: `Conta recorrente: ${subscription.serviceName}`,
        subtitle: 'Pagamento fixo previsto',
        category: 'Serviços & Assinaturas' as const,
        amount: -subscription.amount,
        date: dueDate,
        type: 'expense' as const,
        paymentMethod: 'Pendente',
        status: 'pending' as const,
      },
      isPending: true,
    }];
  });

  const monthEntries = [
    ...monthTransactions.map((transaction) => ({ transaction, isPending: false })),
    ...pendingSubscriptions,
  ].sort((a, b) => new Date(b.transaction.date).getTime() - new Date(a.transaction.date).getTime());
  const displayList = limit ? monthEntries.slice(0, limit) : monthEntries;

  const handleStartEditing = () => {
    if (!selectedTx) return;
    const transactionDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedTx.date)
      ? new Date(`${selectedTx.date}T00:00:00`)
      : new Date(selectedTx.date);
    setEditTitle(selectedTx.title);
    setEditDate(Number.isNaN(transactionDate.getTime())
      ? ''
      : [
        transactionDate.getFullYear(),
        String(transactionDate.getMonth() + 1).padStart(2, '0'),
        String(transactionDate.getDate()).padStart(2, '0'),
      ].join('-'));
    setEditAmount(Math.abs(selectedTx.amount).toFixed(2));
    setEditError(null);
    setIsEditing(true);
  };

  const handleSaveEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTx) return;

    const amount = Number(editAmount);
    const date = new Date(`${editDate}T12:00:00`);
    if (!editTitle.trim() || !Number.isFinite(amount) || amount <= 0 || !editDate || Number.isNaN(date.getTime())) {
      setEditError('Confira o nome, a data e o valor do lançamento.');
      return;
    }

    const updatedTransaction: Transaction = {
      ...selectedTx,
      title: editTitle.trim(),
      date: date.toISOString(),
      amount: selectedTx.amount < 0 ? -amount : amount,
    };

    setIsSaving(true);
    setEditError(null);
    try {
      await updateTransaction(updatedTransaction);
      setSelectedTx(null);
      setIsEditing(false);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Não foi possível salvar as alterações.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 shadow-sm border border-slate-100 dark:border-slate-800">
      {/* Header */}
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_2.75rem] items-start gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Histórico Recente
          </h2>
          <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">
            {isCurrentMonth
              ? `Lançamentos de ${monthLabel} e previsões futuras`
              : `Todos os lançamentos e contas fixas de ${monthLabel}`}
          </span>
        </div>
        <div className="relative h-11 w-11 shrink-0 rounded-xl bg-slate-100 text-slate-600 focus-within:ring-2 focus-within:ring-blue-500 dark:bg-slate-800 dark:text-slate-300">
          <CalendarDays aria-hidden="true" className="absolute inset-0 m-auto h-5 w-5" />
          <input
            type="month"
            aria-label="Selecionar mês do histórico recente"
            value={selectedMonthValue}
            onChange={(event) => {
              if (!/^\d{4}-\d{2}$/.test(event.target.value)) return;
              setSelectedMonthValue(event.target.value);
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>
      </div>

      {/* List */}
      {displayList.length === 0 ? (
        <div className="py-8 text-center text-slate-400 text-xs">
          Nenhuma conta fixa encontrada neste período.
        </div>
      ) : (
        <div className="scrollbar-none max-h-[min(55vh,28rem)] overflow-y-auto overscroll-contain pr-1 divide-y divide-slate-100 dark:divide-slate-800">
          {displayList.map(({ transaction: tx, isPending }) => {
            const { icon: Icon, bg } = getCategoryIcon(tx.category);
            const isPositive = tx.amount > 0;
            const isForecast = !isPending && tx.status !== 'pending' && isAfterToday(tx.date);

            return (
              <div
                key={tx.id}
                onClick={isPending ? undefined : () => setSelectedTx(tx)}
                className={`py-3 flex items-center justify-between gap-3 -mx-2 px-2 rounded-2xl transition-colors ${
                  isPending ? '' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer group'
                }`}
              >
                {/* Left: Icon & Title */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${bg}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {tx.title}
                    </p>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 truncate">
                      <span>{tx.category}</span>
                      <span>·</span>
                      <span>{formatDate(tx.date)}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Value & Indicator */}
                <div className="text-right shrink-0">
                  <p
                    className={`text-sm font-bold tabular-nums ${
                      isPositive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {privacyMode ? '••••' : formatCurrency(tx.amount, true)}
                  </p>
                  <p className={`text-[10px] truncate max-w-[100px] ${
                    isPending || tx.status === 'pending'
                      ? 'text-amber-600 dark:text-amber-400'
                      : isForecast
                        ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}>
                    {isPending || tx.status === 'pending'
                      ? 'Pendente'
                      : isForecast
                        ? 'Previsto'
                        : tx.paymentMethod || 'Liquidado'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Transaction Details Modal */}
      {selectedTx && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          onClick={() => setSelectedTx(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-100 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center mb-4">
              <div
                className={`w-14 h-14 rounded-3xl mx-auto flex items-center justify-center mb-3 ${
                  getCategoryIcon(selectedTx.category).bg
                }`}
              >
                {React.createElement(getCategoryIcon(selectedTx.category).icon, { className: 'w-7 h-7' })}
              </div>
              <h3 className="break-words text-lg font-bold text-slate-900 dark:text-white">
                {selectedTx.title}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {selectedTx.subtitle || selectedTx.category}
              </p>
              <div
                className={`text-2xl font-black mt-2 tabular-nums ${
                  selectedTx.amount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatCurrency(selectedTx.amount, true)}
              </div>
            </div>

            {isEditing ? (
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div>
                  <label htmlFor="edit-transaction-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome
                  </label>
                  <input
                    id="edit-transaction-title"
                    type="text"
                    required
                    maxLength={100}
                    value={editTitle}
                    disabled={isFixedTransaction(selectedTx)}
                    onChange={(event) => setEditTitle(event.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                  />
                  {isFixedTransaction(selectedTx) && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Altere o nome desta conta na seção Contas Recorrentes.
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="edit-transaction-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data
                  </label>
                  <input
                    id="edit-transaction-date"
                    type="date"
                    required
                    value={editDate}
                    onChange={(event) => setEditDate(event.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="edit-transaction-amount" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Valor (R$)
                  </label>
                  <input
                    id="edit-transaction-amount"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    required
                    value={editAmount}
                    onChange={(event) => setEditAmount(event.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                {editError && (
                  <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {editError}
                  </p>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setIsEditing(false);
                      setEditError(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {isSaving ? 'Salvando...' : 'Salvar alterações'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-4 text-xs space-y-2 mb-4">
                  <div className="flex justify-between text-slate-500">
                    <span>Categoria</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedTx.category}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Data</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{formatDate(selectedTx.date)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Forma de Pagamento</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedTx.paymentMethod || 'Conta Corrente'}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Status</span>
                    <span className={`font-semibold ${
                      selectedTx.status === 'pending'
                        ? 'text-amber-600 dark:text-amber-400'
                        : isAfterToday(selectedTx.date)
                          ? 'text-blue-600 dark:text-blue-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}>
                      {selectedTx.status === 'pending'
                        ? 'Pendente'
                        : isAfterToday(selectedTx.date)
                          ? 'Previsto'
                          : 'Concluído'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleStartEditing}
                    className="col-span-2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Editar lançamento
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteTransaction(selectedTx.id);
                      setSelectedTx(null);
                    }}
                    className="py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                  >
                    Excluir Transação
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTx(null)}
                    className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
