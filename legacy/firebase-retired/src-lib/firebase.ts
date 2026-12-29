import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'fras57112@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'platform_settings', 'global'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function explainPermissionDenied(path?: string | null): string {
  const p = path || '';
  if (p.includes('dispatch_offers') || p.includes('orders/')) {
    return 'تعذر تنفيذ العملية على الطلب. تأكد أن حسابك نشط ومعتمد وأن الطلب مسند إليك وفي حالة تسمح بهذا الإجراء.';
  }
  if (p.includes('wallets') || p.includes('wallet_transactions')) {
    return 'لا يمكن الوصول إلى هذه المحفظة؛ كل حساب يرى ويتحكم بمحفظته الخاصة فقط.';
  }
  if (p.includes('user_roles') || p.includes('user_permissions') || p.includes('role_permissions')) {
    return 'تعديل الأدوار والصلاحيات محصور بحساب الإدارة المعتمدة.';
  }
  if (p.includes('withdrawal_requests')) {
    return 'تعذر تنفيذ طلب السحب؛ تحقق من نوع الحساب وحالة المحفظة.';
  }
  return 'تم رفض العملية من نظام الأمان؛ يرجى التحقق من حالة اعتماد حسابك أو إعادة تسجيل الدخول.';
}

export function extractFriendlyError(error: unknown, fallback = 'تعذر إتمام العملية، يرجى المحاولة مرة أخرى.'): string {
  if (!(error instanceof Error)) return fallback;
  const msg = error.message;
  if (msg.startsWith('{') && msg.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(msg) as FirestoreErrorInfo;
      if (
        parsed.error.includes('Missing or insufficient permissions') ||
        parsed.error.includes('permission-denied')
      ) {
        return explainPermissionDenied(parsed.path);
      }
      return parsed.error || fallback;
    } catch {
      return fallback;
    }
  }
  if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
    return explainPermissionDenied();
  }
  if (msg.includes('unavailable') || msg.includes('offline')) {
    return 'انقطع الاتصال بالخادم، تحقق من الشبكة وأعد المحاولة.';
  }
  return msg || fallback;
}
