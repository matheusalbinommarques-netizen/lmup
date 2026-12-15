import { writable } from 'svelte/store';

/**
 * Estado da conexão com o banco quando outra aba muda o schema (§8.2.1).
 * - outdated: outra aba abriu uma versão mais nova; esta fechou a conexão.
 * - blocked: esta aba quer atualizar o banco, mas outra aba antiga o mantém aberto.
 */
export type DbConnectionState = 'ok' | 'outdated' | 'blocked';
export const dbConnection = writable<DbConnectionState>('ok');
