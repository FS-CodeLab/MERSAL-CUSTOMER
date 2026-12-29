import { supabase } from '../lib/supabase';

export type MersalSignupRole = 'citizen' | 'captain' | 'merchant';

export function normalizePalestinianPhoneForSupabase(input: string): string | null {
  const digits = input.replace(/[\s()+-]/g, '');
  if (/^05[69]\d{7}$/.test(digits)) return `+970${digits.slice(1)}`;
  if (/^9705[69]\d{7}$/.test(digits)) return `+${digits}`;
  if (/^05[69]\d{7}$/.test(digits)) return `+970${digits.slice(1)}`;
  return null;
}

/**
 * Phone + password registration. Supabase Auth phone confirmation must be
 * configured in the Supabase dashboard to match MERSAL's approved policy.
 * Role is intentionally not accepted from user metadata: public signups
 * receive the citizen role from the trusted database trigger.
 */
export async function registerCitizenWithPhone(
  phoneInput: string,
  password: string,
  fullName: string,
) {
  const phone = normalizePalestinianPhoneForSupabase(phoneInput);
  if (!phone) throw new Error('رقم الجوال غير صحيح. استخدم رقمًا فلسطينيًا يبدأ بـ 059 أو 056.');
  if (password.length < 8) throw new Error('كلمة المرور يجب ألا تقل عن 8 خانات.');
  if (fullName.trim().length < 2) throw new Error('يرجى إدخال الاسم الكامل.');

  const { data, error } = await supabase.auth.signUp({
    phone,
    password,
    options: { data: { full_name: fullName.trim() } },
  });
  if (error) throw error;
  return data;
}

export async function sendCitizenLoginOtp(phoneInput: string) {
  const phone = normalizePalestinianPhoneForSupabase(phoneInput);
  if (!phone) throw new Error('رقم الجوال غير صحيح. أدخل رقمًا يبدأ بـ 059 أو 056.');
  const { error } = await supabase.auth.signInWithOtp({
    phone,
    options: { shouldCreateUser: false },
  });
  if (error) throw error;
}

export async function verifyCitizenLoginOtp(phoneInput: string, token: string) {
  const phone = normalizePalestinianPhoneForSupabase(phoneInput);
  if (!phone) throw new Error('رقم الجوال غير صحيح.');
  if (!/^\\d{6}$/.test(token.trim())) throw new Error('أدخل رمز التحقق المكوّن من 6 أرقام.');
  const { data, error } = await supabase.auth.verifyOtp({
    phone,
    token: token.trim(),
    type: 'sms',
  });
  if (error) throw error;
  return data;
}

export async function signInWithPhoneAndPassword(phoneInput: string, password: string) {
  const phone = normalizePalestinianPhoneForSupabase(phoneInput);
  if (!phone) throw new Error('رقم الجوال غير صحيح.');
  const { data, error } = await supabase.auth.signInWithPassword({ phone, password });
  if (error) throw error;
  return data;
}

export async function signOutFromSupabase() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
