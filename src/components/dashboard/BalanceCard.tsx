import React, { lazy, Suspense, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, ArrowDownLeft, ChevronDown, PlusCircle } from 'lucide-react';
import { useFinology } from '../../context/FinologyContext';
import { formatCurrency } from '../../utils/formatters';
import type { Transaction } from '../../types/finology';
import type { BalancePoint } from './RechartsBalanceLine';

const RechartsBalanceLine = lazy(() => import('./RechartsBalanceLine').then((module) => ({ default: module.RechartsBalanceLine })));

const getTransactionDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date)
  ? new Date(`${date}T00:00:00`)
  : new Date(date);

const isAfterToday = (date: Date) => {
  const today = new Date();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
    > new Date(today.getFullYear(), today.getMonth(), today.getDate());
};

const getTransactionFlow = (transaction: Transaction) => {
  if (transaction.type === 'income') return Math.abs(transaction.amount);
  if (transaction.type === 'expense') return -Math.abs(transaction.amount);
  return 0;
};

export const BalanceCard: React.FC = () => {
  const {
    totalIncome,
    totalExpense,
    privacyMode,
    setIsQuickActionOpen,
    transactions,
  } = useFinology();

  const [selectedPeriod, setSelectedPeriod] = useState<'Mês atual' | 'Mês anterior' | 'Tudo'>('Mês atual');
  const [grouping, setGrouping] = useState<'day' | 'month'>('day');
  const [isPeriodMenuOpen, setIsPeriodMenuOpen] = useState(false);
  const [periodMenuPosition, setPeriodMenuPosition] = useState({ top: 0, right: 0 });
  const [hoveredPoint, setHoveredPoint] = useState<BalancePoint | null>(null);

  const now = new Date();
  const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const currentMonthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(now);
  const previousMonthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(previousMonthStart);

  const currentData = useMemo(() => {
    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const start = selectedPeriod === 'Mês atual'
      ? thisMonthStart
      : selectedPeriod === 'Mês anterior'
        ? lastMonthStart
        : null;
    const end = selectedPeriod === 'Tudo' ? null : nextMonthStart;

    const datedTransactions = transactions
      .map((transaction) => ({
        transaction,
        date: getTransactionDate(transaction.date),
      }))
      .filter(({ date }) => !Number.isNaN(date.getTime()));
    if (datedTransactions.length === 0) return [];
    const periodTransactions = datedTransactions
      .filter(({ date }) => (
        ((!start || date >= start) && (!end || date < end))
        || (selectedPeriod === 'Mês atual' && isAfterToday(date))
      ))
      .sort((a, b) => {
        const dateDifference = a.date.getTime() - b.date.getTime();
        if (dateDifference !== 0) return dateDifference;
        if (a.transaction.type === b.transaction.type) return 0;
        return a.transaction.type === 'income' ? -1 : 1;
      });

    let runningBalance = 0;

    if (grouping === 'day') {
      const firstTransaction = periodTransactions[0]?.date ?? datedTransactions[0].date;
      const rangeStart = start
        ? new Date(start)
        : new Date(firstTransaction.getFullYear(), firstTransaction.getMonth(), 1);
      rangeStart.setHours(0, 0, 0, 0);
      const today = new Date();
      const todayTimestamp = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
      const latestFlowTimestamp = periodTransactions.reduce((latest, { transaction, date }) => (
        transaction.type === 'income' || transaction.type === 'expense'
          ? Math.max(latest, date.getTime())
          : latest
      ), todayTimestamp);
      const rangeEnd = new Date(Math.max(todayTimestamp, latestFlowTimestamp));
      rangeEnd.setHours(0, 0, 0, 0);

      const dailyFlows = new Map<string, { income: number; expense: number }>();
      for (const { transaction, date } of periodTransactions) {
        const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
        const totals = dailyFlows.get(key) ?? { income: 0, expense: 0 };
        if (transaction.type === 'income') totals.income += Math.abs(transaction.amount);
        if (transaction.type === 'expense') totals.expense += Math.abs(transaction.amount);
        dailyFlows.set(key, totals);
      }

      const dailyPoints: BalancePoint[] = [];
      for (const day = new Date(rangeStart); day <= rangeEnd; day.setDate(day.getDate() + 1)) {
        const key = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
        const date = new Date(day);
        const dateLabel = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(date).replace('.', '');
        const fullDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(date);
        const isForecast = isAfterToday(date);
        const totals = dailyFlows.get(key);

        if (!totals || (totals.income === 0 && totals.expense === 0)) {
          dailyPoints.push({ date: dateLabel, fullDate, balance: runningBalance, flow: 0, isForecast });
          continue;
        }

        if (totals.income > 0) {
          runningBalance += totals.income;
          dailyPoints.push({
            date: dateLabel,
            fullDate,
            balance: runningBalance,
            flow: totals.income,
            flowType: 'income',
            isForecast,
          });
        }

        if (totals.expense > 0) {
          runningBalance -= totals.expense;
          dailyPoints.push({
            date: dateLabel,
            fullDate,
            balance: runningBalance,
            flow: -totals.expense,
            flowType: 'expense',
            isForecast,
          });
        }
      }
      return dailyPoints;
    }

    const monthlyFlows = new Map<string, { date: Date; flow: number; isForecast: boolean }>();
    for (const { transaction, date } of periodTransactions) {
      const flow = getTransactionFlow(transaction);
      if (flow === 0) continue;
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      const bucket = monthlyFlows.get(key) ?? {
        date: new Date(date.getFullYear(), date.getMonth(), 1),
        flow: 0,
        isForecast: false,
      };
      bucket.flow += flow;
      bucket.isForecast ||= isAfterToday(date);
      monthlyFlows.set(key, bucket);
    }

    return Array.from(monthlyFlows.values())
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .map(({ date, flow, isForecast }) => {
        runningBalance += flow;
        return {
          date: new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' }).format(date).replace('.', ''),
          fullDate: new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date),
          balance: runningBalance,
          flow,
          flowType: 'month' as const,
          isForecast,
        };
      });
  }, [grouping, selectedPeriod, transactions]);

  const periodTotals = useMemo(() => {
    if (selectedPeriod === 'Tudo') return { income: totalIncome, expense: totalExpense };

    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - (selectedPeriod === 'Mês anterior' ? 1 : 0), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    return transactions.reduce((totals, transaction) => {
      const date = getTransactionDate(transaction.date);
      const isInPeriod = date >= start && date < end;
      const isFutureForecast = selectedPeriod === 'Mês atual' && isAfterToday(date);
      if (Number.isNaN(date.getTime()) || (!isInPeriod && !isFutureForecast)) return totals;
      if (transaction.type === 'income') totals.income += Math.abs(transaction.amount);
      if (transaction.type === 'expense') totals.expense += Math.abs(transaction.amount);
      return totals;
    }, { income: 0, expense: 0 });
  }, [selectedPeriod, totalIncome, totalExpense, transactions]);

  const hasForecast = currentData.some((point) => point.isForecast && point.flow !== 0);

  // If user is hovering a specific point, reflect that value in the header
  const displayBalance = hoveredPoint?.balance
    ?? currentData[currentData.length - 1]?.balance
    ?? 0;
  const displayDateNotice = hoveredPoint
    ? `${hoveredPoint.isForecast ? 'Previsão para' : 'Acumulado em'} ${hoveredPoint.fullDate}`
    : hasForecast
      ? 'Receitas menos despesas, incluindo previsões futuras'
      : currentData.length > 0 ? 'Receitas menos despesas no período' : 'Sem movimentações neste período';

  return (
    <div className="relative rounded-3xl bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 p-5 sm:p-6 text-white shadow-xl shadow-blue-700/20">
      {/* Keep decorative glows clipped without clipping the period menu. */}
      <div className="absolute inset-0 overflow-hidden rounded-3xl pointer-events-none">
        <div className="absolute -top-16 -right-16 w-48 h-48 bg-white/10 rounded-full blur-2xl" />
        <div className="absolute -bottom-16 -left-16 w-48 h-48 bg-indigo-500/20 rounded-full blur-2xl" />
      </div>

      {/* Top Header inside Card */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="max-w-[170px] text-[10px] leading-tight font-medium text-blue-100 uppercase tracking-wider sm:max-w-none sm:text-xs">
            {hoveredPoint
              ? 'Ponto Selecionado'
              : selectedPeriod === 'Mês anterior'
                ? `Acumulado de ${previousMonthLabel} a ${currentMonthLabel}`
                : selectedPeriod === 'Mês atual'
                  ? hasForecast ? 'Saldo acumulado + previsões' : 'Saldo acumulado do mês'
                  : 'Saldo acumulado'}
          </span>
        </div>

        {/* Period Selector Dropdown */}
        <div>
          <button
            type="button"
            aria-label="Selecionar período do gráfico de saldo"
            aria-haspopup="listbox"
            aria-expanded={isPeriodMenuOpen}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setPeriodMenuPosition({ top: rect.bottom + 8, right: window.innerWidth - rect.right });
              setIsPeriodMenuOpen((open) => !open);
            }}
            className="flex items-center gap-2 rounded-full border border-white/20 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-950/10 transition-colors hover:border-white/35 hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <span>{selectedPeriod}</span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isPeriodMenuOpen ? 'rotate-180' : ''}`} />
          </button>
          {isPeriodMenuOpen && createPortal(
            <>
              <button
                type="button"
                aria-label="Fechar opções de período"
                className="fixed inset-0 z-[9998] cursor-default"
                onClick={() => setIsPeriodMenuOpen(false)}
              />
              <div
                role="listbox"
                aria-label="Período do gráfico de saldo"
                style={{ top: periodMenuPosition.top, right: periodMenuPosition.right }}
                className="fixed z-[9999] min-w-36 overflow-hidden rounded-xl border border-white/10 bg-slate-900/95 p-1 text-xs text-slate-100 shadow-2xl shadow-slate-950/40 backdrop-blur-xl"
              >
                {(['Mês atual', 'Mês anterior', 'Tudo'] as const).map((period) => (
                  <button
                    key={period}
                    type="button"
                    role="option"
                    aria-selected={selectedPeriod === period}
                    onClick={() => {
                      setSelectedPeriod(period);
                      setIsPeriodMenuOpen(false);
                      setHoveredPoint(null);
                    }}
                    className={`block w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-blue-500/20 ${
                      selectedPeriod === period ? 'bg-blue-500/15 font-semibold text-blue-300' : 'text-slate-200'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </>,
            document.body,
          )}
        </div>
      </div>

      {/* Primary Balance Display */}
      <div className="relative z-10 mb-1">
        <div className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums transition-all">
          {privacyMode ? '••••••••' : formatCurrency(displayBalance)}
        </div>
        <div className="flex items-center gap-2 mt-1">
          <span className={`text-xs ${hoveredPoint ? 'text-amber-200 font-semibold' : 'text-blue-200'}`}>
            {privacyMode ? '••••' : displayDateNotice}
          </span>
        </div>
      </div>

      {/* Interactive Recharts Line Graph with Touch/Hover Tooltip */}
      <div className="relative z-10 my-2 -mx-2">
        <div className="mb-1 flex justify-end px-2">
          <div className="inline-flex rounded-lg bg-slate-950/20 p-0.5" role="group" aria-label="Agrupar gráfico por">
            <button type="button" aria-pressed={grouping === 'day'} onClick={() => { setGrouping('day'); setHoveredPoint(null); }} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${grouping === 'day' ? 'bg-white/20 text-white' : 'text-blue-100/70 hover:text-white'}`}>Dia</button>
            <button type="button" aria-pressed={grouping === 'month'} onClick={() => { setGrouping('month'); setHoveredPoint(null); }} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${grouping === 'month' ? 'bg-white/20 text-white' : 'text-blue-100/70 hover:text-white'}`}>Mês</button>
          </div>
        </div>
        <Suspense fallback={<div className="h-[120px] w-full animate-pulse rounded-xl bg-white/10" aria-label="Carregando gráfico" />}>
          <RechartsBalanceLine
            data={currentData}
            privacyMode={privacyMode}
            onHoverPoint={(pt) => setHoveredPoint(pt)}
          />
        </Suspense>
      </div>

      {/* Bottom Summary Bar with mini metrics */}
      <div className="relative z-10 mt-3 pt-3 border-t border-white/15 grid grid-cols-2 gap-3 text-center">
        {/* Entradas */}
        <div className="bg-white/10 hover:bg-white/15 transition-colors p-2.5 rounded-xl">
          <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-blue-200 mb-0.5">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-300" />
            <span>{hasForecast ? 'Receitas + previstas' : 'Total Receitas'}</span>
          </div>
          <div className="text-sm sm:text-base font-bold text-emerald-300 tabular-nums truncate">
            {privacyMode ? '••••' : formatCurrency(periodTotals.income)}
          </div>
        </div>

        {/* Despesas */}
        <div className="bg-white/10 hover:bg-white/15 transition-colors p-2.5 rounded-xl">
          <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-blue-200 mb-0.5">
            <ArrowUpRight className="w-3.5 h-3.5 text-rose-300" />
            <span>{hasForecast ? 'Despesas + previstas' : 'Total Despesas'}</span>
          </div>
          <div className="text-sm sm:text-base font-bold text-rose-300 tabular-nums truncate">
            {privacyMode ? '••••' : formatCurrency(-periodTotals.expense)}
          </div>
        </div>
      </div>

      {/* Quick Action Shortcut inside card */}
      <div className="relative z-10 mt-3">
        <button
          type="button"
          onClick={() => setIsQuickActionOpen(true)}
          className="w-full py-2.5 px-3 rounded-xl bg-white text-blue-700 text-xs font-bold hover:bg-blue-50 transition-all shadow flex items-center justify-center gap-1.5 active:scale-98 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Novo Lançamento (Receita / Despesa)</span>
        </button>
      </div>
    </div>
  );
};
