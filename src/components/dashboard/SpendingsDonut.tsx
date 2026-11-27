import React, { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { useFinology } from '../../context/FinologyContext';
import { formatCurrency } from '../../utils/formatters';
import { getSubscriptionDueDateForMonth, getSubscriptionPaymentForMonth } from '../../utils/subscriptions';

interface SpendingCategory {
  category: string;
  amount: number;
  forecastAmount: number;
  color: string;
  percent: number;
}

const categoryColors: Record<string, string> = {
  'Alimentação': '#3B82F6',
  'Lazer & Compras': '#EC4899',
  'Transporte': '#10B981',
  'Saúde': '#F59E0B',
  'Serviços & Assinaturas': '#8B5CF6',
  'Moradia': '#06B6D4',
  'Educação': '#F97316',
  'Cuidados pessoais': '#D946EF',
  'Pets': '#84CC16',
  'Viagens': '#14B8A6',
  'Impostos & Taxas': '#EF4444',
  'Outros': '#94A3B8',
};

const getCategoryColor = (category: string) => {
  if (categoryColors[category]) return categoryColors[category];

  const hash = Array.from(category).reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
  return `hsl(${hash % 360}, 72%, 62%)`;
};

const getCurrentMonthValue = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const parseTransactionDate = (value: string) => (
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
);

const isAfterToday = (value: string) => {
  const date = parseTransactionDate(value);
  if (!Number.isFinite(date.getTime())) return false;
  const today = new Date();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
    > new Date(today.getFullYear(), today.getMonth(), today.getDate());
};

export const SpendingsDonut: React.FC = () => {
  const { transactions, subscriptions, privacyMode } = useFinology();
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const [selectedMonthValue, setSelectedMonthValue] = useState(getCurrentMonthValue);
  const [year, month] = selectedMonthValue.split('-').map(Number);
  const selectedMonth = new Date(year, month - 1, 1);
  const nextMonth = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 1);
  const now = new Date();
  const isCurrentMonth = selectedMonth.getFullYear() === now.getFullYear()
    && selectedMonth.getMonth() === now.getMonth();
  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(selectedMonth);

  const transactionExpenseEntries = transactions.flatMap((transaction) => {
    if (transaction.type !== 'expense') return [];
    const date = parseTransactionDate(transaction.date);
    if (!Number.isFinite(date.getTime())) return [];
    const isInSelectedMonth = date >= selectedMonth && date < nextMonth;
    const isForecast = transaction.status === 'pending' || isAfterToday(transaction.date);
    if (!isInSelectedMonth && !(isCurrentMonth && isAfterToday(transaction.date))) return [];
    return [{ category: transaction.category, amount: Math.abs(transaction.amount), isForecast }];
  });

  const subscriptionExpenseEntries = subscriptions.flatMap((subscription) => {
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
      || !Number.isFinite(dueDateValue.getTime())
      || getSubscriptionPaymentForMonth(
        transactions,
        subscription.serviceName,
        dueDateValue.getFullYear(),
        dueDateValue.getMonth()
      )
    ) return [];

    return [{ category: subscription.category, amount: Math.abs(subscription.amount), isForecast: true }];
  });

  const expenseEntries = [...transactionExpenseEntries, ...subscriptionExpenseEntries];
  const totalExpense = expenseEntries.reduce((total, entry) => total + entry.amount, 0);
  const forecastEntries = expenseEntries.filter((entry) => entry.isForecast);
  const totalForecast = forecastEntries.reduce((total, entry) => total + entry.amount, 0);
  const actualCount = expenseEntries.length - forecastEntries.length;

  const categoryTotals = new Map<string, { amount: number; forecastAmount: number }>();
  expenseEntries.forEach((entry) => {
    const totals = categoryTotals.get(entry.category) ?? { amount: 0, forecastAmount: 0 };
    totals.amount += entry.amount;
    if (entry.isForecast) totals.forecastAmount += entry.amount;
    categoryTotals.set(entry.category, totals);
  });

  const categories: SpendingCategory[] = Array.from(categoryTotals, ([category, totals]) => ({
    category,
    amount: totals.amount,
    forecastAmount: totals.forecastAmount,
    color: getCategoryColor(category),
    percent: totalExpense > 0 ? (totals.amount / totalExpense) * 100 : 0,
  })).sort((a, b) => b.amount - a.amount);

  // SVG Donut calculation
  const size = 160;
  const strokeWidth = 16;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const segmentGap = 3;

  let accumulatedPercent = 0;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 shadow-sm border border-slate-100 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Gastos por Categoria
          </h2>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {isCurrentMonth
              ? `Gastos de ${monthLabel} e previsões futuras`
              : `Gastos de ${monthLabel} e previsões`}
          </span>
        </div>
        <div className="relative h-11 w-11 shrink-0 rounded-xl bg-slate-100 text-slate-600 focus-within:ring-2 focus-within:ring-blue-500 dark:bg-slate-800 dark:text-slate-300">
          <CalendarDays aria-hidden="true" className="absolute inset-0 m-auto h-5 w-5" />
          <input
            type="month"
            aria-label="Selecionar mês de gastos por categoria"
            value={selectedMonthValue}
            onChange={(event) => {
              if (!/^\d{4}-\d{2}$/.test(event.target.value)) return;
              setSelectedMonthValue(event.target.value);
              setHoveredCategory(null);
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-6 justify-center">
        {/* SVG Donut */}
        <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
          <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90 overflow-visible">
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="transparent"
              stroke="currentColor"
              strokeWidth={strokeWidth}
              className="text-slate-100 dark:text-slate-800"
            />
            {categories.map((cat) => {
              const arcLength = (cat.percent / 100) * circumference;
              const strokeDasharray = `${Math.max(0, arcLength - segmentGap)} ${circumference}`;
              const strokeDashoffset = -((accumulatedPercent / 100) * circumference);
              accumulatedPercent += cat.percent;

              const isHovered = hoveredCategory === cat.category;

              return (
                <circle
                  key={cat.category}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="transparent"
                  stroke={cat.color}
                  strokeWidth={isHovered ? strokeWidth + 2 : strokeWidth}
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="butt"
                  opacity={hoveredCategory && !isHovered ? 0.55 : 1}
                  className="cursor-pointer transition-[stroke-width,opacity] duration-150 ease-out"
                  onMouseEnter={() => setHoveredCategory(cat.category)}
                  onMouseLeave={() => setHoveredCategory(null)}
                />
              );
            })}
          </svg>

          {/* Center Text inside Donut */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
              {hoveredCategory || (totalForecast > 0 ? 'Total + previsto' : 'Total Gasto')}
            </span>
            <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
              {privacyMode
                ? '••••'
                : formatCurrency(
                    hoveredCategory
                      ? (categories.find(c => c.category === hoveredCategory)?.amount || totalExpense)
                      : totalExpense
                  )}
            </span>
            <span className="text-[10px] text-slate-400">
              {actualCount} realizados · {forecastEntries.length} previstos
            </span>
          </div>
        </div>

        {/* Legend / Breakdown List */}
        <div className="min-w-0 flex-1 w-full space-y-2">
          {categories.length === 0 && (
            <p className="py-4 text-center text-xs text-slate-400 dark:text-slate-500">
              Nenhuma despesa ou previsão neste mês.
            </p>
          )}
          {categories.map((cat) => (
            <div
              key={cat.category}
              onMouseEnter={() => setHoveredCategory(cat.category)}
              onMouseLeave={() => setHoveredCategory(null)}
              className={`flex items-center justify-between p-2 rounded-xl text-xs transition-colors cursor-pointer ${
                hoveredCategory === cat.category
                  ? 'bg-slate-100 dark:bg-slate-800'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="min-w-0 flex-1 font-medium text-slate-700 dark:text-slate-300 truncate sm:max-w-[130px]">
                  {cat.category}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-slate-400 font-mono text-[11px]">{Math.round(cat.percent)}%</span>
                <div className="text-right">
                  <span className="block font-bold text-slate-900 dark:text-white tabular-nums">
                    {privacyMode ? '•••' : formatCurrency(cat.amount)}
                  </span>
                  {cat.forecastAmount > 0 && (
                    <span className="block text-[10px] text-blue-600 dark:text-blue-400">
                      {privacyMode ? '••• previsto' : `${formatCurrency(cat.forecastAmount)} previsto`}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
