'use client';

import { useSyncExternalStore } from 'react';
import { hasSyncFailed } from '@/lib/sync/client';
import { getConnection, subscribeToSync, type Connection } from '@/lib/sync/state';

/** This device's connection, or null without one. Undefined while the server draws the page, because it can't know. */
export const useConnection = () => useSyncExternalStore<Connection | null | undefined>(subscribeToSync, getConnection, () => undefined);

/** Whether the server couldn't be reached the last time. */
export const useSyncFailed = () => useSyncExternalStore(subscribeToSync, hasSyncFailed, () => false);
