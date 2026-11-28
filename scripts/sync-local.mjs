import {
  readFile,
  writeFile,
  mkdir,
  stat,
  rename,
  appendFile,
} from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { synchronize, runNpm } from './local-sync-core.mjs';
import { acquireLocalLock } from './local-process-lock.mjs';
import { ensureServer } from './publish-local.mjs';
import { auditLocalRelease } from './local-security-policy.mjs';
import { validateSyncConfig } from './local-sync-config.mjs';

const project =
  process.env.LMU_INSTALLATION_PROJECT ||
  fileURLToPath(new URL('../', import.meta.url));
const storage = join(project, '.local-app');
const configPath = join(storage, 'sync-config.json');
const statusPath = join(storage, 'sync-status.json');
const logPath = join(storage, 'sync.log');
await mkdir(storage, { recursive: true });
// Registro da última execução pela tarefa (.local-app/sync-run.json, gravado
// pelo start-local-sync.ps1). O Agendador mostra sempre 0 para a tarefa (ela
// roda pelo conhost.exe --headless); o resultado real fica aqui. "running" de
// um lançador que já não existe (mesmo PID com outro início = PID
// reaproveitado) é uma execução interrompida.
function launcherStart(pid) {
  if (process.platform !== 'win32') return null;
  try {
    return execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-Process -Id ${Number(pid)} -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')`,
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 15_000 },
    ).trim();
  } catch {
    return '';
  }
}
function launcherRunning(run) {
  const pid = Number(run.launcherPid);
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error.code !== 'EPERM') return false;
  }
  const started = launcherStart(pid);
  if (started === null) return true;
  return (
    !!started &&
    Math.abs(Date.parse(started) - Date.parse(run.launcherStartedAt)) < 2000
  );
}
async function readRun() {
  const text = await readFile(join(storage, 'sync-run.json'), 'utf8').catch(
    () => null,
  );
  if (text === null) return null;
  let run;
  try {
    run = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { state: 'unknown', message: 'Registro da execução ilegível.' };
  }
  if (run.state === 'running' && !launcherRunning(run))
    return { ...run, state: 'abandoned' };
  return run;
}

if (process.argv.includes('--status')) {
  const text = await readFile(statusPath, 'utf8').catch(() => null);
  let status = text ?? 'A sincronização ainda não executou.';
  try {
    if (text !== null) status = JSON.parse(text);
  } catch {
    // Mostra o texto como está.
  }
  console.log(JSON.stringify({ status, run: await readRun() }, null, 2));
} else {
  const unlock = await acquireLocalLock(join(storage, 'sync-daemon.lock'));
  const progress = async (step) => {
    await writeFile(
      statusPath,
      JSON.stringify(
        { state: 'validating', step, checkedAt: new Date().toISOString() },
        null,
        2,
      ),
    );
  };
  const cycle = async () => {
    let result;
    try {
      if ((await stat(logPath).catch(() => null))?.size > 5 * 1024 * 1024)
        await rename(logPath, `${logPath}.previous`);
      await ensureServer();
      const config = JSON.parse(await readFile(configPath, 'utf8'));
      if (!config.enabled) result = { state: 'paused', reason: 'disabled' };
      else {
        await validateSyncConfig(config, storage);
        result = await synchronize({
          project: config.checkout,
          storage,
          config,
          verify: async () => {
            await progress('dependencies');
            await runNpm(
              config.checkout,
              config.npmCli,
              ['ci', '--no-audit', '--no-fund'],
              logPath,
            );
            await progress('audit');
            await auditLocalRelease({
              project: config.checkout,
              storage,
              npmCli: config.npmCli,
              logPath,
            });
            await progress('verify');
            await runNpm(
              config.checkout,
              config.npmCli,
              ['run', 'verify'],
              logPath,
            );
            await progress('pwa');
            await runNpm(
              config.checkout,
              config.npmCli,
              ['run', 'test:pwa'],
              logPath,
            );
            await progress('package');
            await runNpm(
              config.checkout,
              config.npmCli,
              ['run', 'test:package'],
              logPath,
            );
          },
        });
      }
    } catch (error) {
      result = { state: 'error', message: error.message };
    }
    result.checkedAt = new Date().toISOString();
    await writeFile(statusPath, JSON.stringify(result, null, 2));
    await appendFile(logPath, `${JSON.stringify(result)}\n`);
    console.log(JSON.stringify(result));
  };
  try {
    do {
      await cycle();
      if (!process.argv.includes('--daemon')) break;
      await new Promise((done) => setTimeout(done, 5 * 60 * 1000));
    } while (process.argv.includes('--daemon'));
  } finally {
    await unlock();
  }
}
