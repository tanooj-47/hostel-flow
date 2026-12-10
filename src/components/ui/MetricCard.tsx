'use client';

import React from 'react';
import { Card, CardContent } from './Card';
import { cn } from '@/lib/utils';
import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';

interface MetricCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  variant?: 'blue' | 'emerald' | 'amber' | 'purple' | 'slate' | 'red';
  trend?: {
    value: string;
    isPositive?: boolean;
  };
  className?: string;
}

export function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  variant = 'blue',
  trend,
  className,
}: MetricCardProps) {
  const iconVariants = {
    blue: 'bg-blue-50 text-blue-600 border border-blue-200/60',
    emerald: 'bg-emerald-50 text-emerald-600 border border-emerald-200/60',
    amber: 'bg-amber-50 text-amber-600 border border-amber-200/60',
    purple: 'bg-purple-50 text-purple-600 border border-purple-200/60',
    slate: 'bg-slate-100 text-slate-700 border border-slate-200',
    red: 'bg-red-50 text-red-600 border border-red-200/60',
  };

  return (
    <Card
      hoverable
      className={cn('overflow-hidden transition-all duration-200', className)}
    >
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex-1 space-y-1.5 pr-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {title}
            </p>
            <div className="flex items-baseline space-x-2">
              <span className="text-2xl font-bold tabular-nums tracking-tight text-slate-900">
                {value}
              </span>
              {trend && (
                <span
                  className={cn(
                    'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-semibold',
                    trend.isPositive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700'
                  )}
                >
                  {trend.isPositive ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  <span>{trend.value}</span>
                </span>
              )}
            </div>
            {subtitle && (
              <p className="truncate text-xs leading-normal text-slate-500">
                {subtitle}
              </p>
            )}
          </div>
          <div
            className={cn(
              'shadow-xs flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
              iconVariants[variant]
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
