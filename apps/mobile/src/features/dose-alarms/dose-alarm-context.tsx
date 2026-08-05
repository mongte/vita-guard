import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import type { StackTodayItem } from '@/entities/stack';
import { useAuth } from '@/features/auth/auth-context';
import { stackTodayKeys } from '@/features/stack-today/keys';

import {
  cancelDoseAlarmsForItem,
  configureNotificationHandler,
  reconcileDoseAlarms,
  type ReconcileResult,
} from './schedule';
import {
  getDosePermissionStatus,
  notificationsSupported,
  requestDosePermissions,
  type DosePermissionStatus,
} from './permissions';

type DoseAlarmContextValue = {
  permission: DosePermissionStatus;
  lastResult: ReconcileResult | null;
  reconcile: () => Promise<ReconcileResult | null>;
  ensurePermissionAndSync: () => Promise<DosePermissionStatus>;
  cancelForItem: (stackItemId: string) => Promise<number>;
  readPermission: () => Promise<DosePermissionStatus>;
};

const DoseAlarmContext = createContext<DoseAlarmContextValue | null>(null);

/**
 * Single mount point for local dose reliability contract (reschedule triggers).
 * Reconcile uses a mutex + trailing dirty re-run so concurrent cold-start /
 * stack-cache events never drop a needed reschedule (I1).
 */
export function DoseAlarmProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const qc = useQueryClient();
  const [permission, setPermission] = useState<DosePermissionStatus>('undetermined');
  const [lastResult, setLastResult] = useState<ReconcileResult | null>(null);
  const running = useRef(false);
  const needsRerun = useRef(false);
  const lastResultRef = useRef<ReconcileResult | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => {
    configureNotificationHandler();
  }, []);

  const readPermission = useCallback(async () => {
    const status = await getDosePermissionStatus();
    setPermission(status);
    return status;
  }, []);

  const reconcile = useCallback(async (): Promise<ReconcileResult | null> => {
    if (!sessionRef.current || !notificationsSupported()) return null;

    // Concurrent call while a run is in flight → mark dirty for trailing re-run (I1)
    if (running.current) {
      needsRerun.current = true;
      return lastResultRef.current;
    }

    running.current = true;
    let result: ReconcileResult | null = null;

    try {
      // Re-run until a full pass completes with no concurrent dirty marks.
      do {
        needsRerun.current = false;

        const status = await readPermission();
        if (status !== 'granted') {
          result = await reconcileDoseAlarms([]);
          lastResultRef.current = result;
          setLastResult(result);
          continue;
        }

        const queries = qc.getQueriesData<StackTodayItem[]>({ queryKey: stackTodayKeys.all });
        let items: StackTodayItem[] = [];
        for (const [, data] of queries) {
          if (Array.isArray(data)) {
            items = data;
            break;
          }
        }

        result = await reconcileDoseAlarms(items);
        lastResultRef.current = result;
        setLastResult(result);
      } while (needsRerun.current);
    } finally {
      running.current = false;
    }

    // Race after lock release: another caller dirtied us between last while-check and unlock.
    if (needsRerun.current) {
      return reconcile();
    }

    return result;
  }, [qc, readPermission]);

  const ensurePermissionAndSync = useCallback(async (): Promise<DosePermissionStatus> => {
    const status = await requestDosePermissions();
    setPermission(status);
    if (status === 'granted') {
      // Design reschedule trigger #4 — permission granted → full reconcile
      await reconcile();
      // Trust remote token refresh on first grant (PR9). Skip in Expo Go —
      // getExpoPushTokenAsync logs Android ERROR there (SDK 53+).
      void import('@/shared/lib/runtime').then(({ remotePushSupported }) => {
        if (!remotePushSupported()) return;
        void import('@/features/push-register/register-push').then((m) =>
          m.registerPushForCurrentUser(),
        );
      });
    }
    return status;
  }, [reconcile]);

  useEffect(() => {
    if (!session) return;
    void readPermission().then((status) => {
      if (status === 'granted') void reconcile();
    });
  }, [session, readPermission, reconcile]);

  useEffect(() => {
    if (!session) return;
    const onChange = (next: AppStateStatus) => {
      if (next === 'active') void reconcile();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [session, reconcile]);

  useEffect(() => {
    if (!session) return;
    const unsub = qc.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated') return;
      const key = event.query.queryKey;
      if (Array.isArray(key) && key[0] === 'stack-today') {
        void reconcile();
      }
    });
    return unsub;
  }, [session, qc, reconcile]);

  const value = useMemo<DoseAlarmContextValue>(
    () => ({
      permission,
      lastResult,
      reconcile,
      ensurePermissionAndSync,
      cancelForItem: cancelDoseAlarmsForItem,
      readPermission,
    }),
    [permission, lastResult, reconcile, ensurePermissionAndSync, readPermission],
  );

  return <DoseAlarmContext.Provider value={value}>{children}</DoseAlarmContext.Provider>;
}

export function useDoseAlarmSync(): DoseAlarmContextValue {
  const ctx = useContext(DoseAlarmContext);
  if (!ctx) {
    throw new Error('useDoseAlarmSync must be used within DoseAlarmProvider');
  }
  return ctx;
}
