import React from 'react';
import { OrderStatus } from '../types';
import { ORDER_STATUS_LABELS } from '../lib/pricing';

const STATUS_COLOR_DARK: Record<OrderStatus, string> = {
  pending: 'text-slate-300',
  searching_captain: 'text-amber-300',
  offered: 'text-[#DFC27E]',
  accepted: 'text-sky-300',
  picked_up: 'text-cyan-300',
  on_the_way: 'text-indigo-300',
  delivered: 'text-emerald-300',
  completed: 'text-emerald-400',
  cancelled: 'text-rose-400',
  disputed: 'text-orange-400',
};

const STATUS_COLOR_ADAPTIVE: Record<OrderStatus, string> = {
  pending: 'text-slate-600 dark:text-slate-300',
  searching_captain: 'text-amber-700 dark:text-amber-300',
  offered: 'text-[#9F7C33] dark:text-[#F5DE8A]',
  accepted: 'text-sky-700 dark:text-sky-300',
  picked_up: 'text-cyan-700 dark:text-cyan-300',
  on_the_way: 'text-indigo-700 dark:text-indigo-300',
  delivered: 'text-emerald-700 dark:text-emerald-300',
  completed: 'text-emerald-700 dark:text-emerald-400',
  cancelled: 'text-rose-600 dark:text-rose-400',
  disputed: 'text-orange-700 dark:text-orange-400',
};

export const OrderStatusText: React.FC<{
  status: OrderStatus;
  className?: string;
  variant?: 'dark' | 'adaptive';
}> = ({ status, className = '', variant = 'dark' }) => {
  const palette = variant === 'adaptive' ? STATUS_COLOR_ADAPTIVE : STATUS_COLOR_DARK;
  return (
    <span className={`font-bold whitespace-nowrap ${palette[status] || palette.pending} ${className}`}>
      {ORDER_STATUS_LABELS[status] || status}
    </span>
  );
};

export const GenericStatusText: React.FC<{ status: string; variant?: 'dark' | 'adaptive' }> = ({
  status,
  variant = 'dark',
}) => {
  const darkMap: Record<string, { label: string; color: string }> = {
    new: { label: 'جديد', color: 'text-sky-300' },
    active: { label: 'نشط ومفعّل', color: 'text-emerald-400' },
    approved: { label: 'معتمد', color: 'text-emerald-400' },
    paid: { label: 'مدفوع', color: 'text-emerald-400' },
    settled: { label: 'مسوّى', color: 'text-emerald-400' },
    resolved: { label: 'تم الحل', color: 'text-emerald-400' },
    completed: { label: 'مكتمل', color: 'text-emerald-400' },
    pending: { label: 'قيد المراجعة', color: 'text-[#DFC27E]' },
    pending_review: { label: 'قيد المراجعة', color: 'text-[#DFC27E]' },
    documents_required: { label: 'نواقص مستندات', color: 'text-orange-300' },
    pending_registration_fee: { label: 'بانتظار الرسوم', color: 'text-amber-300' },
    requested: { label: 'مطلوب', color: 'text-[#DFC27E]' },
    under_review: { label: 'قيد المراجعة', color: 'text-amber-300' },
    processing: { label: 'قيد التنفيذ', color: 'text-sky-300' },
    cancelled: { label: 'ملغي', color: 'text-slate-400' },
    open: { label: 'مفتوح', color: 'text-amber-300' },
    in_progress: { label: 'قيد المعالجة', color: 'text-sky-300' },
    suspended: { label: 'موقوف', color: 'text-rose-400' },
    rejected: { label: 'مرفوض', color: 'text-rose-400' },
    reversed: { label: 'معكوس مالياً', color: 'text-rose-300' },
    failed: { label: 'فشل', color: 'text-rose-400' },
    closed: { label: 'مغلق', color: 'text-slate-400' },
    expired: { label: 'منتهي الصلاحية', color: 'text-slate-400' },
    superseded: { label: 'تم إسناده لغيرك', color: 'text-slate-400' },
    accepted: { label: 'مقبول', color: 'text-emerald-400' },
    preparing: { label: 'قيد التجهيز', color: 'text-amber-300' },
    ready: { label: 'جاهز للاستلام', color: 'text-emerald-400' },
    refunded: { label: 'تم الاسترداد', color: 'text-emerald-400' },
    pending_refund: { label: 'بانتظار الاسترداد', color: 'text-amber-300' },
    waiting: { label: 'بانتظار رد العميل', color: 'text-amber-300' },
    assigned: { label: 'تم التعيين', color: 'text-sky-300' },
  };
  const adaptiveMap: Record<string, { label: string; color: string }> = {
    new: { label: 'جديد', color: 'text-sky-700 dark:text-sky-300' },
    active: { label: 'نشط ومفعّل', color: 'text-emerald-700 dark:text-emerald-400' },
    approved: { label: 'معتمد', color: 'text-emerald-700 dark:text-emerald-400' },
    paid: { label: 'مدفوع', color: 'text-emerald-700 dark:text-emerald-400' },
    settled: { label: 'مسوّى', color: 'text-emerald-700 dark:text-emerald-400' },
    resolved: { label: 'تم الحل', color: 'text-emerald-700 dark:text-emerald-400' },
    completed: { label: 'مكتمل', color: 'text-emerald-700 dark:text-emerald-400' },
    pending: { label: 'قيد المراجعة', color: 'text-amber-700 dark:text-[#F5DE8A]' },
    pending_review: { label: 'قيد المراجعة', color: 'text-amber-700 dark:text-[#F5DE8A]' },
    documents_required: { label: 'نواقص مستندات', color: 'text-orange-700 dark:text-orange-300' },
    pending_registration_fee: { label: 'بانتظار الرسوم', color: 'text-amber-700 dark:text-amber-300' },
    requested: { label: 'مطلوب', color: 'text-amber-700 dark:text-[#F5DE8A]' },
    under_review: { label: 'قيد المراجعة', color: 'text-amber-700 dark:text-amber-300' },
    processing: { label: 'قيد التنفيذ', color: 'text-sky-700 dark:text-sky-300' },
    cancelled: { label: 'ملغي', color: 'text-slate-600 dark:text-slate-400' },
    open: { label: 'مفتوح', color: 'text-amber-700 dark:text-amber-300' },
    in_progress: { label: 'قيد المعالجة', color: 'text-sky-700 dark:text-sky-300' },
    suspended: { label: 'موقوف', color: 'text-rose-600 dark:text-rose-400' },
    rejected: { label: 'مرفوض', color: 'text-rose-600 dark:text-rose-400' },
    reversed: { label: 'معكوس مالياً', color: 'text-rose-600 dark:text-rose-300' },
    failed: { label: 'فشل', color: 'text-rose-600 dark:text-rose-400' },
    closed: { label: 'مغلق', color: 'text-slate-600 dark:text-slate-400' },
    expired: { label: 'منتهي الصلاحية', color: 'text-slate-600 dark:text-slate-400' },
    superseded: { label: 'تم إسناده لغيرك', color: 'text-slate-600 dark:text-slate-400' },
    accepted: { label: 'مقبول', color: 'text-emerald-700 dark:text-emerald-400' },
    preparing: { label: 'قيد التجهيز', color: 'text-amber-700 dark:text-amber-300' },
    ready: { label: 'جاهز للاستلام', color: 'text-emerald-700 dark:text-emerald-400' },
    refunded: { label: 'تم الاسترداد', color: 'text-emerald-700 dark:text-emerald-400' },
    pending_refund: { label: 'بانتظار الاسترداد', color: 'text-amber-700 dark:text-amber-300' },
    waiting: { label: 'بانتظار رد العميل', color: 'text-amber-700 dark:text-amber-300' },
    assigned: { label: 'تم التعيين', color: 'text-sky-700 dark:text-sky-300' },
  };
  const info = (variant === 'adaptive' ? adaptiveMap : darkMap)[status] || {
    label: status,
    color: variant === 'adaptive' ? 'text-slate-600 dark:text-slate-300' : 'text-slate-300',
  };
  return <span className={`font-bold whitespace-nowrap ${info.color}`}>{info.label}</span>;
};
