// Lançador da tarefa agendada (start-local-sync.ps1) no Windows PowerShell 5.1,
// rodado direto ou pelo conhost.exe --headless (como a tarefa o roda, sem
// janela): espera só o processo do ciclo, mesmo que ele deixe um filho aberto
// (como o servidor da porta 5174), e grava o resultado real de cada execução em
// .local-app/sync-run.json. O conhost devolve sempre 0, então o código de saída
// da tarefa no Agendador não diz se o ciclo falhou; o registro diz.
//
// Os testes com o Agendador de Tarefas de verdade (troca da ação, foco da
// janela, interrupção, recriação) criam e apagam tarefas sintéticas "LMUP
// Teste Janela ..." e precisam de uma área de trabalho interativa: só rodam com
// LMUP_TEST_SCHEDULED_TASK=1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  appendFile,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('./', import.meta.url));
const windows = process.platform === 'win32';
const onlyWindows =
  !windows && 'só no Windows (tarefa agendada e PowerShell 5.1)';
const scheduler =
  onlyWindows ||
  (process.env.LMUP_TEST_SCHEDULED_TASK !== '1' &&
    'cria tarefas agendadas sintéticas: rode com LMUP_TEST_SCHEDULED_TASK=1');
const LIMIT_MS = 30_000;
const system32 = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
const powershell = join(
  system32,
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe',
);
const conhost = join(system32, 'conhost.exe');

// Ciclo sintético no lugar do sync-local.mjs: registra onde rodou e o que o
// registro da execução dizia durante ele, escreve nos dois logs, abre um filho
// persistente como o ensureServer abre o servidor (destacado, saída num log
// próprio), grava um sync-status.json se o plano pedir e sai conforme
// .local-app/test-cycle.json (a tarefa agendada não recebe variáveis do teste).
const CYCLE = `
import { spawn } from 'node:child_process';
import { openSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const storage = join(process.cwd(), '.local-app');
const plan = JSON.parse(readFileSync(join(storage, 'test-cycle.json'), 'utf8'));
const run = JSON.parse(readFileSync(join(storage, 'sync-run.json'), 'utf8').replace(/^\\uFEFF/, ''));
writeFileSync(join(storage, 'cycle.json'), JSON.stringify({
  cwd: process.cwd(),
  project: process.env.LMU_INSTALLATION_PROJECT,
  run,
}));
console.log('ciclo concluido');
console.error('aviso do ciclo');
const log = openSync(join(storage, 'child.log'), 'a');
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
  detached: true,
  windowsHide: true,
  stdio: ['ignore', log, log],
});
child.unref();
writeFileSync(join(storage, 'child.pid'), String(child.pid));
await new Promise((done) => setTimeout(done, plan.delay ?? 0));
if (plan.status)
  writeFileSync(join(storage, 'sync-status.json'), JSON.stringify({ state: plan.status, checkedAt: new Date().toISOString() }));
if (plan.exit === 'throw') throw Error('falha no ciclo');
process.exitCode = plan.exit;
`;

// Instalação sintética num caminho com espaços. `launchers` é a pasta do
// lançador relativa ao projeto: 'scripts' (instalador) ou '.local-app'
// (lançador da instalação atual).
async function installation({
  node = process.execPath,
  launchers = 'scripts',
} = {}) {
  const project = await mkdtemp(join(tmpdir(), 'lmup lançador '));
  await mkdir(join(project, '.local-app', 'agent', 'scripts'), {
    recursive: true,
  });
  await mkdir(join(project, launchers), { recursive: true });
  await copyFile(
    join(here, 'start-local-sync.ps1'),
    join(project, launchers, 'start-local-sync.ps1'),
  );
  await writeFile(
    join(project, '.local-app', 'sync-config.json'),
    JSON.stringify({ node }),
  );
  await writeFile(
    join(project, '.local-app', 'agent', 'scripts', 'sync-local.mjs'),
    CYCLE,
  );
  return project;
}

const plan = (project, exit, delay = 0, status = null) =>
  writeFile(
    join(project, '.local-app', 'test-cycle.json'),
    JSON.stringify({ exit, delay, status }),
  );

// Espera o processo sem pipes: um filho que os herdasse prenderia o teste, não
// o lançador.
function run(file, args, project) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn(file, args, {
      cwd: project,
      stdio: 'ignore',
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(Error(`O lançador não terminou em ${LIMIT_MS} ms.`));
    }, LIMIT_MS);
    child.on('error', reject);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, elapsed: Date.now() - started });
    });
  });
}

const launcherArgs = (project, launchers) => [
  '-NoProfile',
  '-NonInteractive',
  '-ExecutionPolicy',
  'RemoteSigned',
  '-File',
  join(project, launchers, 'start-local-sync.ps1'),
];

// O lançador rodado direto (execução manual).
const launch = (project, launchers = 'scripts') =>
  run(powershell, launcherArgs(project, launchers), project);

// Como a tarefa o roda: pelo conhost.exe --headless, sem janela.
const launchHeadless = (project, launchers = 'scripts') =>
  run(
    conhost,
    ['--headless', powershell, ...launcherArgs(project, launchers)],
    project,
  );

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function withInstallation(options, body) {
  const project = await installation(options);
  const childPid = async () =>
    Number(await readFile(join(project, '.local-app', 'child.pid'), 'utf8'));
  try {
    await body(project, childPid);
  } finally {
    // Encerra o filho sintético mesmo quando o teste falha antes de lê-lo.
    const pid = await childPid().catch(() => null);
    if (pid && alive(pid)) process.kill(pid);
    await rm(project, { recursive: true, force: true, maxRetries: 5 });
  }
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const read = (project, name) =>
  readFile(join(project, '.local-app', name), 'utf8');
const json = async (project, name) =>
  JSON.parse((await read(project, name)).replace(/^\uFEFF/, ''));
const logRecords = async (project) =>
  (await read(project, 'sync.log').catch(() => ''))
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line.replace(/^\uFEFF/, '')));

async function assertCycleRan(project) {
  const cycle = await json(project, 'cycle.json');
  assert.ok(same(cycle.cwd, project), `diretório: ${cycle.cwd}`);
  assert.ok(same(cycle.project, project), `projeto: ${cycle.project}`);
  assert.match(await read(project, 'sync-launch.log'), /ciclo concluido/);
  assert.match(await read(project, 'sync-launch-error.log'), /aviso do ciclo/);
  return cycle;
}

// O registro final de uma execução: identificador, início e fim, estado e o
// código de saída real do ciclo; durante o ciclo, a mesma execução "running".
async function assertRun(project, { state, exitCode }) {
  const record = await json(project, 'sync-run.json');
  assert.equal(record.state, state);
  assert.equal(record.exitCode, exitCode);
  assert.match(record.id, /^[0-9a-f-]{36}$/);
  assert.ok(Date.parse(record.startedAt) <= Date.parse(record.finishedAt));
  const logged = (await logRecords(project)).filter(
    (line) => line.event === 'sync-run' && line.id === record.id,
  );
  assert.equal(logged.length, 1, 'uma linha final no sync.log');
  assert.equal(logged[0].state, state);
  assert.equal(logged[0].exitCode, exitCode);
  return record;
}

// Resultado da tarefa (código de saída) por mecanismo: direto, o do ciclo;
// pelo conhost, sempre 0.
for (const [name, start, taskCode] of [
  ['o lançador', launch, (code) => code],
  ['o conhost --headless', launchHeadless, () => 0],
]) {
  test(
    `${name} termina com o ciclo, não espera o filho persistente e registra a execução`,
    { skip: onlyWindows },
    async () => {
      await withInstallation({}, async (project, childPid) => {
        await plan(project, 0);
        const { code } = await start(project);
        assert.equal(code, 0);
        assert.ok(alive(await childPid()), 'o filho do ciclo continua aberto');
        const cycle = await assertCycleRan(project);
        const record = await assertRun(project, {
          state: 'succeeded',
          exitCode: 0,
        });
        assert.equal(
          cycle.run.state,
          'running',
          'em andamento durante o ciclo',
        );
        assert.equal(cycle.run.id, record.id, 'a mesma execução');
        assert.equal(cycle.run.exitCode, null);
      });
    },
  );

  test(
    `falha do ciclo fica registrada com o código real por ${name}, mesmo com o filho aberto`,
    { skip: onlyWindows },
    async () => {
      for (const [exit, expected] of [
        [7, 7],
        ['throw', 1],
      ])
        await withInstallation({}, async (project, childPid) => {
          await plan(project, exit);
          const { code } = await start(project);
          assert.equal(code, taskCode(expected), `tarefa, ciclo ${exit}`);
          await assertRun(project, { state: 'failed', exitCode: expected });
          assert.ok(
            alive(await childPid()),
            'o filho do ciclo continua aberto',
          );
        });
    },
  );

  test(
    `sem conseguir iniciar o ciclo, ${name} registra a falha`,
    { skip: onlyWindows },
    async () => {
      const project = await installation({
        node: join(tmpdir(), 'lmup-sem-node', 'node.exe'),
      });
      try {
        await plan(project, 0);
        const { code } = await start(project);
        assert.equal(code, taskCode(1));
        const record = await assertRun(project, {
          state: 'failed',
          exitCode: 1,
        });
        assert.match(record.message, /n.o iniciou/);
      } finally {
        await rm(project, { recursive: true, force: true, maxRetries: 5 });
      }
    },
  );
}

test(
  'o conhost --headless roda o lançador da própria pasta, também em .local-app',
  { skip: onlyWindows },
  async () => {
    await withInstallation(
      { launchers: '.local-app' },
      async (project, childPid) => {
        await plan(project, 0);
        const { code } = await launchHeadless(project, '.local-app');
        assert.equal(code, 0);
        assert.ok(alive(await childPid()));
        await assertCycleRan(project);
        await assertRun(project, { state: 'succeeded', exitCode: 0 });
      },
    );
  },
);

test(
  'cada execução tem registro próprio: um sucesso antigo não vale para a seguinte',
  { skip: onlyWindows },
  async () => {
    await withInstallation({}, async (project, childPid) => {
      await plan(project, 0, 0, 'current');
      await launch(project);
      const first = await assertRun(project, {
        state: 'succeeded',
        exitCode: 0,
      });
      assert.equal(
        first.sync.state,
        'current',
        'status gravado nesta execução',
      );
      // O filho persistente da primeira execução seguraria a pasta.
      process.kill(await childPid());

      // A seguinte falha sem gravar sync-status.json: o status antigo
      // (current) continua no disco, mas não é ligado a esta execução.
      await plan(project, 7);
      await launch(project);
      const second = await assertRun(project, { state: 'failed', exitCode: 7 });
      assert.notEqual(second.id, first.id);
      assert.equal(second.sync, null);
      assert.equal((await json(project, 'sync-status.json')).state, 'current');
      const ids = (await logRecords(project))
        .filter((line) => line.event === 'sync-run')
        .map((line) => [line.id, line.state]);
      assert.deepEqual(ids, [
        [first.id, 'succeeded'],
        [second.id, 'failed'],
      ]);
    });
  },
);

// Processo PowerShell que informa o próprio início (como o lançador grava) e
// fica aberto.
function holdLauncher() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      powershell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "(Get-Process -Id $PID).StartTime.ToUniversalTime().ToString('o'); Start-Sleep -Seconds 60",
      ],
      { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
    );
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (/\S\r?\n/.test(out))
        resolve({ pid: child.pid, startedAt: out.trim(), child });
    });
    child.on('error', reject);
  });
}

async function finishedPid() {
  const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((done) => child.on('exit', done));
  return child.pid;
}

const runningRecord = (pid, startedAt, extra = {}) => ({
  id: '00000000-0000-4000-8000-000000000001',
  state: 'running',
  startedAt: new Date().toISOString(),
  finishedAt: null,
  exitCode: null,
  launcherPid: pid,
  launcherStartedAt: startedAt,
  sync: null,
  message: null,
  ...extra,
});

test(
  'execução interrompida: o registro "running" de um lançador que sumiu vira "abandoned"',
  { skip: onlyWindows },
  async () => {
    await withInstallation({}, async (project) => {
      const dead = await finishedPid();
      const stale = runningRecord(
        dead,
        new Date(Date.now() - 60_000).toISOString(),
      );
      await writeFile(
        join(project, '.local-app', 'sync-run.json'),
        JSON.stringify(stale),
      );
      assert.equal((await syncStatus(project)).run.state, 'abandoned');

      await plan(project, 0);
      await launch(project);
      const record = await assertRun(project, {
        state: 'succeeded',
        exitCode: 0,
      });
      assert.notEqual(record.id, stale.id);
      const abandoned = (await logRecords(project)).filter(
        (line) => line.id === stale.id,
      );
      assert.deepEqual(
        abandoned.map((line) => line.state),
        ['abandoned'],
        'a interrompida fica no sync.log',
      );
      assert.equal((await syncStatus(project)).run.state, 'succeeded');
    });
  },
);

test(
  'com outra execução em andamento, o lançador não roda o ciclo nem apaga o registro dela',
  { skip: onlyWindows },
  async () => {
    await withInstallation({}, async (project) => {
      const holder = await holdLauncher();
      try {
        const busy = runningRecord(holder.pid, holder.startedAt);
        await writeFile(
          join(project, '.local-app', 'sync-run.json'),
          JSON.stringify(busy),
        );
        await plan(project, 0);
        const { code } = await launch(project);
        assert.equal(code, 1);
        assert.deepEqual(await json(project, 'sync-run.json'), busy);
        await assert.rejects(read(project, 'cycle.json'), 'o ciclo não rodou');
        const skipped = (await logRecords(project)).filter(
          (line) => line.event === 'sync-run-skipped',
        );
        assert.equal(skipped.length, 1);
        assert.equal(skipped[0].running, busy.id);
        assert.equal((await syncStatus(project)).run.state, 'running');

        // Mesmo PID com outro início (PID reaproveitado) também é interrompida.
        await writeFile(
          join(project, '.local-app', 'sync-run.json'),
          JSON.stringify({
            ...busy,
            launcherStartedAt: new Date(
              Date.parse(busy.launcherStartedAt) - 3600_000,
            ).toISOString(),
          }),
        );
        assert.equal((await syncStatus(project)).run.state, 'abandoned');
      } finally {
        holder.child.kill();
      }
    });
  },
);

// app:sync-status (sync-local.mjs --status) da instalação sintética.
function syncStatus(project) {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [join(here, 'sync-local.mjs'), '--status'],
      {
        env: { ...process.env, LMU_INSTALLATION_PROJECT: project },
        windowsHide: true,
      },
      (error, stdout) => (error ? reject(error) : resolve(JSON.parse(stdout))),
    );
  });
}

test('sync-local --status mostra o status do ciclo e o registro da execução', async () => {
  const project = await mkdtemp(join(tmpdir(), 'lmup status '));
  try {
    await mkdir(join(project, '.local-app'));
    assert.deepEqual(await syncStatus(project), {
      status: 'A sincronização ainda não executou.',
      run: null,
    });
    await writeFile(
      join(project, '.local-app', 'sync-status.json'),
      JSON.stringify({
        state: 'current',
        checkedAt: '2026-11-28T10:00:00.000Z',
      }),
    );
    const finished = {
      ...runningRecord(1, '2026-11-28T09:59:00.000Z'),
      state: 'failed',
      exitCode: 7,
      finishedAt: '2026-11-28T10:01:00.000Z',
    };
    await writeFile(
      join(project, '.local-app', 'sync-run.json'),
      '\uFEFF' + JSON.stringify(finished),
    );
    const shown = await syncStatus(project);
    assert.equal(shown.status.state, 'current');
    assert.deepEqual(shown.run, finished, 'concluída não é reinterpretada');
    await appendFile(join(project, '.local-app', 'sync-run.json'), '{');
    assert.equal((await syncStatus(project)).run.state, 'unknown');
  } finally {
    await rm(project, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('o instalador e a troca da ação usam o conhost --headless com RemoteSigned e aceitam as tarefas anteriores', async () => {
  const text = await readFile(join(here, 'install-local-sync.ps1'), 'utf8');
  const action = text.match(/\$syncAction = New-ScheduledTaskAction (.+)/);
  assert.ok(action, 'ação da tarefa no instalador');
  assert.match(action[1], /System32\\conhost\.exe/);
  assert.match(
    action[1],
    /'--headless "' \+ \$syncPowerShell \+ '" -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "' \+ \$syncLauncher \+ '"'/,
  );
  assert.doesNotMatch(action[1], /wscript|Bypass/i);
  const guard = text.match(/if \(\$syncTask -and (.+)\) \{ throw/);
  assert.ok(guard, 'validação da tarefa existente');
  assert.match(guard[1], /\$syncLauncher/);
  assert.match(guard[1], /\$syncLegacyHidden/);
  const task = await readFile(join(here, 'local-sync-task-action.ps1'), 'utf8');
  assert.ok(
    task.includes(
      `('--headless "' + $powershell + '" -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "' + $launcher + '"')`,
    ),
    'a troca da ação usa os mesmos argumentos do instalador',
  );
  assert.doesNotMatch(task, /New-ScheduledTaskAction -Execute \$wscript/);
  await assert.rejects(
    readFile(join(here, 'start-local-sync-hidden.js')),
    'o iniciador wscript/JScript não existe mais',
  );
});

// --- Agendador de Tarefas de verdade (opcional) ---------------------------

function shell(script, env = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      powershell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        // Sem isso o PowerShell escreve no código de página do console e os
        // acentos (inclusive do caminho de teste) chegam trocados.
        `[Console]::OutputEncoding = [Text.Encoding]::UTF8\n${script}`,
      ],
      {
        env: { ...process.env, ...env },
        windowsHide: true,
        timeout: 120_000,
        maxBuffer: 4 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error) {
          error.message += `\n${stderr}`;
          reject(error);
        } else resolve(stdout.trim());
      },
    );
  });
}

const taskEnv = (name, project) => ({
  LMUP_T_NAME: name,
  LMUP_T_PROJECT: project,
});

// Igual ao que o instalador registrava antes do iniciador oculto, com o
// lançador em .local-app (como na instalação atual) e o gatilho de repetição
// daqui a 30 dias, para não disparar sozinho durante o teste.
async function registerConsoleTask(name, project) {
  await shell(
    `$u = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$l = Join-Path $env:LMUP_T_PROJECT '.local-app\\start-local-sync.ps1'
$a = New-ScheduledTaskAction -Execute '${powershell}' -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $l + '"') -WorkingDirectory $env:LMUP_T_PROJECT
$t = @((New-ScheduledTaskTrigger -AtLogOn -User $u), (New-ScheduledTaskTrigger -Once -At (Get-Date).AddDays(30) -RepetitionInterval (New-TimeSpan -Minutes 5)))
$s = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
$p = New-ScheduledTaskPrincipal -UserId $u -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $env:LMUP_T_NAME -Action $a -Trigger $t -Settings $s -Principal $p -Description 'LMUP: teste sintético do iniciador oculto' | Out-Null`,
    taskEnv(name, project),
  );
}

const exportTask = (name) =>
  shell('Export-ScheduledTask -TaskName $env:LMUP_T_NAME', {
    LMUP_T_NAME: name,
  });

// Definição sem espaços entre elementos, com ou sem a ação.
const normal = (xml, { actions = true } = {}) => {
  let text = xml.replace(/>\s+</g, '><').trim();
  if (!actions) text = text.replace(/<Actions[\s\S]*<\/Actions>/, '');
  return text;
};

const taskAction = (name, project, mode, env = {}) =>
  shell(
    `& (Join-Path $env:LMUP_T_SCRIPTS 'local-sync-task-action.ps1') -Mode ${mode} -TaskName $env:LMUP_T_NAME -BackupDirectory (Join-Path $env:LMUP_T_PROJECT '.local-app') -Backup $env:LMUP_T_BACKUP -WaitSeconds 60`,
    { ...taskEnv(name, project), LMUP_T_SCRIPTS: here, ...env },
  );

// Observa, enquanto a tarefa roda, toda troca de janela em primeiro plano e
// toda janela de console que aparece (SetWinEventHook: nada escapa entre duas
// leituras, ao contrário de consultar a janela ativa de tempos em tempos).
const WATCHER = `
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Diagnostics; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class LmupWatch {
  public delegate void Proc(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, Proc proc, uint pid, uint tid, uint flags);
  [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
  [DllImport("user32.dll")] static extern int PeekMessage(out MSG m, IntPtr hwnd, uint a, uint b, uint remove);
  [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
  [DllImport("user32.dll")] static extern uint MsgWaitForMultipleObjects(uint n, IntPtr[] handles, bool all, uint ms, uint mask);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder text, int size);
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
  public static List<string> Events = new List<string>();
  static Proc keep;
  public static string Describe(string kind, IntPtr hwnd) {
    uint pid; GetWindowThreadProcessId(hwnd, out pid);
    StringBuilder c = new StringBuilder(256); GetClassName(hwnd, c, 256);
    string name = "?"; try { name = Process.GetProcessById((int)pid).ProcessName; } catch {}
    return kind + "\\t" + DateTime.Now.ToString("HH:mm:ss.fff") + "\\t" + pid + "\\t" + name + "\\t" + c;
  }
  public static void Run(string stop) {
    keep = delegate(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time) {
      if (hwnd == IntPtr.Zero || obj != 0) return;
      if (ev == 3) { Events.Add(Describe("foreground", hwnd)); return; }
      StringBuilder c = new StringBuilder(256); GetClassName(hwnd, c, 256);
      string k = c.ToString();
      if (k == "ConsoleWindowClass" || k == "CASCADIA_HOSTING_WINDOW_CLASS" || k == "PseudoConsoleWindow") Events.Add(Describe("console", hwnd));
    };
    IntPtr a = SetWinEventHook(3, 3, IntPtr.Zero, keep, 0, 0, 0);
    IntPtr b = SetWinEventHook(0x8002, 0x8002, IntPtr.Zero, keep, 0, 0, 0);
    Console.WriteLine("ready"); Console.Out.Flush();
    DateTime end = DateTime.UtcNow.AddSeconds(120);
    MSG m;
    while (DateTime.UtcNow < end && !System.IO.File.Exists(stop)) {
      MsgWaitForMultipleObjects(0, null, false, 20, 0x04FF);
      while (PeekMessage(out m, IntPtr.Zero, 0, 0, 1) != 0) { TranslateMessage(ref m); DispatchMessage(ref m); }
    }
    UnhookWinEvent(a); UnhookWinEvent(b);
  }
}
'@
'before' + [char]9 + [LmupWatch]::Describe('window', [LmupWatch]::GetForegroundWindow())
[LmupWatch]::Run($env:LMUP_T_STOP)
[LmupWatch]::Events
'after' + [char]9 + [LmupWatch]::Describe('window', [LmupWatch]::GetForegroundWindow())
`;

// Processos que só aparecem na tela por causa do lançador.
const LAUNCH = /\t(powershell|pwsh|wscript|cscript|node|conhost|git|\?)\t/i;
const CONSOLE =
  /\t(ConsoleWindowClass|CASCADIA_HOSTING_WINDOW_CLASS|PseudoConsoleWindow)$/;

// Dispara a tarefa como o Agendador, espera ela terminar e devolve o
// resultado e o que apareceu na tela antes, durante e depois.
async function runTaskWatched(name, project) {
  const stop = join(project, 'watch.stop');
  const ran = join(project, '.local-app', 'cycle.json');
  await rm(stop, { force: true });
  await rm(ran, { force: true });
  // Em arquivo: pela entrada padrão (-Command -) o here-string não funciona.
  const script = join(project, 'watch-focus.ps1');
  await writeFile(script, WATCHER);
  const watcher = spawn(
    powershell,
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      script,
    ],
    {
      env: { ...process.env, LMUP_T_STOP: stop },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  let output = '';
  let errors = '';
  const ready = new Promise((resolve, reject) => {
    watcher.stdout.on('data', (chunk) => {
      output += chunk;
      if (/^ready$/m.test(output)) resolve();
    });
    watcher.stderr.on('data', (chunk) => (errors += chunk));
    watcher.on('exit', () => reject(Error(`observador saiu: ${errors}`)));
  });
  const finished = new Promise((resolve) => watcher.on('exit', resolve));
  await ready;
  const result = await shell(
    // Terminou quando o ciclo já gravou cycle.json e a tarefa voltou a Ready.
    `$started = Get-Date
Start-ScheduledTask -TaskName $env:LMUP_T_NAME
$limit = $started.AddSeconds(60)
do {
  Start-Sleep -Milliseconds 250
  $state = [string](Get-ScheduledTask -TaskName $env:LMUP_T_NAME).State
  $done = $state -eq 'Ready' -and (Test-Path -LiteralPath $env:LMUP_T_RAN)
} while (!$done -and (Get-Date) -lt $limit)
$info = Get-ScheduledTaskInfo -TaskName $env:LMUP_T_NAME
$state + '|' + $info.LastTaskResult + '|' + $done + '|' + [int]((Get-Date) - $started).TotalMilliseconds`,
    { LMUP_T_NAME: name, LMUP_T_RAN: ran },
  );
  // Um instante para uma janela tardia ainda ser vista.
  await new Promise((done) => setTimeout(done, 1500));
  await writeFile(stop, '');
  await finished;
  const [state, code, done, elapsed] = result.split('|');
  assert.equal(done, 'True', `a tarefa não terminou em 60 s (${result})`);
  const lines = output.split(/\r?\n/).filter(Boolean);
  const events = lines.filter((line) => /^(foreground|console)\t/.test(line));
  return {
    state,
    code: Number(code),
    elapsed: Number(elapsed),
    before: lines.find((line) => line.startsWith('before\t')),
    after: lines.find((line) => line.startsWith('after\t')),
    events,
    intrusive: events.filter(
      (line) =>
        line.startsWith('console\t') || LAUNCH.test(line) || CONSOLE.test(line),
    ),
  };
}

async function withScheduledTask(body) {
  const name = `LMUP Teste Janela ${randomBytes(4).toString('hex')}`;
  const project = await installation({ launchers: '.local-app' });
  const childPids = [];
  const childPid = async () => {
    const pid = Number(await read(project, 'child.pid'));
    childPids.push(pid);
    return pid;
  };
  try {
    await registerConsoleTask(name, project);
    await body({ name, project, childPid });
  } finally {
    await shell(
      `if (Get-ScheduledTask -TaskName $env:LMUP_T_NAME -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $env:LMUP_T_NAME; Unregister-ScheduledTask -TaskName $env:LMUP_T_NAME -Confirm:$false }`,
      { LMUP_T_NAME: name },
    ).catch(() => {});
    for (const pid of childPids) if (alive(pid)) process.kill(pid);
    const last = await read(project, 'child.pid').catch(() => null);
    if (last && alive(Number(last))) process.kill(Number(last));
    // Um ciclo interrompido pelo Agendador ainda termina sozinho (o processo
    // do ciclo não é filho do conhost) e segura a pasta por alguns segundos.
    await rm(project, {
      recursive: true,
      force: true,
      maxRetries: 40,
      retryDelay: 1000,
    });
  }
}

test(
  'a tarefa pelo conhost --headless não abre console nem rouba o foco; a ação antiga, sim',
  { skip: scheduler, timeout: 300_000 },
  async (t) => {
    await withScheduledTask(async ({ name, project, childPid }) => {
      // Controle: a ação antiga (powershell.exe direto). Prova que o
      // observador enxerga a janela que incomoda.
      await plan(project, 0, 1500);
      const before = await runTaskWatched(name, project);
      t.diagnostic(`ação antiga: ${JSON.stringify(before, null, 1)}`);
      assert.equal(before.code, 0);
      assert.ok(
        before.intrusive.length > 0,
        'o controle deveria mostrar o console do powershell.exe',
      );
      await childPid();

      const original = await exportTask(name);
      const applied = await taskAction(name, project, 'apply');
      t.diagnostic(applied);
      const backup = applied.match(/Backup da definição anterior: (.+\.xml)/);
      assert.ok(backup, 'o apply informa o backup');
      const changed = await exportTask(name);
      assert.equal(
        normal(changed, { actions: false }),
        normal(original, { actions: false }),
        'gatilhos, usuário e configurações iguais',
      );
      assert.match(
        changed,
        /<Command>[^<]*\\System32\\conhost\.exe<\/Command>/i,
      );
      assert.match(
        changed,
        /<Arguments>--headless "[^"]*\\powershell\.exe" -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "[^"]*\\\.local-app\\start-local-sync\.ps1"<\/Arguments>/i,
      );
      assert.doesNotMatch(changed, /wscript|Bypass/i);
      assert.match(
        changed,
        new RegExp(
          `<WorkingDirectory>${project.replace(/[\\.()[\]]/g, '\\$&')}</WorkingDirectory>`,
        ),
      );

      for (const [exit, state] of [
        [0, 'succeeded'],
        [7, 'failed'],
      ]) {
        await plan(project, exit, 1500);
        const after = await runTaskWatched(name, project);
        t.diagnostic(
          `conhost, ciclo ${exit}: ${JSON.stringify(after, null, 1)}`,
        );
        assert.equal(
          after.state,
          'Ready',
          'a tarefa terminou com o filho aberto',
        );
        // O Agendador não vê o código do ciclo pelo conhost; o registro vê.
        assert.equal(after.code, 0, 'resultado da tarefa no Agendador');
        await assertRun(project, { state, exitCode: exit });
        assert.deepEqual(
          after.intrusive,
          [],
          'nenhum console nem troca de foco',
        );
        // Antes e depois podem diferir porque alguém usa o computador durante
        // o teste (fica no diagnóstico); a janela final nunca é da tarefa.
        assert.ok(
          !LAUNCH.test(after.after) && !CONSOLE.test(after.after),
          `janela final: ${after.after}`,
        );
        assert.ok(alive(await childPid()), 'o filho do ciclo continua aberto');
        await assertCycleRan(project);
      }

      // Reversão: a definição exportada volta inteira.
      await taskAction(name, project, 'rollback', { LMUP_T_BACKUP: backup[1] });
      assert.equal(normal(await exportTask(name)), normal(original));
    });
  },
);

// Espera o ciclo da tarefa começar e devolve o registro "running".
async function waitRunning(project) {
  const limit = Date.now() + 30_000;
  while (!(await read(project, 'cycle.json').catch(() => null))) {
    assert.ok(Date.now() < limit, 'o ciclo não começou');
    await new Promise((done) => setTimeout(done, 250));
  }
  const record = await json(project, 'sync-run.json');
  assert.equal(record.state, 'running');
  return record;
}
async function waitDead(pid, ms) {
  const limit = Date.now() + ms;
  while (alive(pid)) {
    if (Date.now() > limit) return false;
    await new Promise((done) => setTimeout(done, 250));
  }
  return true;
}

test(
  'parar a tarefa no Agendador não esconde o resultado; lançador encerrado à força fica "abandoned"',
  { skip: scheduler, timeout: 300_000 },
  async (t) => {
    await withScheduledTask(async ({ name, project, childPid }) => {
      await taskAction(name, project, 'apply');
      const start = () =>
        shell('Start-ScheduledTask -TaskName $env:LMUP_T_NAME', {
          LMUP_T_NAME: name,
        });

      // 1. Parar pelo Agendador encerra só o conhost: o lançador espera o
      // ciclo terminar e registra o resultado real (falha, aqui).
      await plan(project, 7, 8000);
      await start();
      const stopped = await waitRunning(project);
      await childPid();
      await shell('Stop-ScheduledTask -TaskName $env:LMUP_T_NAME', {
        LMUP_T_NAME: name,
      });
      assert.ok(alive(stopped.launcherPid), 'o lançador segue com o ciclo');
      assert.equal((await syncStatus(project)).run.state, 'running');
      assert.ok(await waitDead(stopped.launcherPid, 30_000));
      const finished = await assertRun(project, {
        state: 'failed',
        exitCode: 7,
      });
      assert.equal(finished.id, stopped.id);

      // 2. Lançador encerrado à força (queda, reinício): fica "running" no
      // disco, aparece como "abandoned" e a execução seguinte o registra.
      await rm(join(project, '.local-app', 'cycle.json'));
      await plan(project, 0, 20_000);
      await start();
      const killed = await waitRunning(project);
      await childPid();
      process.kill(killed.launcherPid);
      assert.ok(await waitDead(killed.launcherPid, 15_000));
      const shown = await syncStatus(project);
      t.diagnostic(JSON.stringify(shown.run));
      assert.equal(shown.run.state, 'abandoned');
      assert.equal(shown.run.id, killed.id);
      assert.equal((await json(project, 'sync-run.json')).state, 'running');

      // O ciclo órfão (20 s) termina sozinho; a próxima execução registra a
      // interrompida no sync.log e a própria.
      await new Promise((done) => setTimeout(done, 21_000));
      await rm(join(project, '.local-app', 'cycle.json'));
      await plan(project, 0, 500);
      const next = await runTaskWatched(name, project);
      assert.equal(next.state, 'Ready');
      const record = await assertRun(project, {
        state: 'succeeded',
        exitCode: 0,
      });
      assert.notEqual(record.id, killed.id);
      const lines = (await logRecords(project)).filter(
        (line) => line.id === killed.id,
      );
      assert.deepEqual(
        lines.map((line) => line.state),
        ['abandoned'],
      );
    });
  },
);

test(
  'a tarefa apagada é recriada do backup só com a ação nova; falha na troca restaura a original; tarefa alheia é recusada',
  { skip: scheduler, timeout: 120_000 },
  async () => {
    await withScheduledTask(async ({ name, project }) => {
      const original = await exportTask(name);
      await assert.rejects(
        taskAction(name, project, 'apply', {
          LMUP_TASK_ACTION_TEST_FAIL: 'after-set',
        }),
        /A tarefa original foi restaurada/,
      );
      assert.equal(normal(await exportTask(name)), normal(original));

      // Como o Defender fez em 22/11: a tarefa some. O recreate a registra de
      // novo a partir da definição exportada, só com a ação trocada.
      const backup = join(project, '.local-app', 'tarefa-exportada.xml');
      await writeFile(backup, '\uFEFF' + original, 'utf16le');
      await shell(
        'Unregister-ScheduledTask -TaskName $env:LMUP_T_NAME -Confirm:$false',
        { LMUP_T_NAME: name },
      );
      await taskAction(name, project, 'recreate', { LMUP_T_BACKUP: backup });
      const recreated = await exportTask(name);
      assert.equal(
        normal(recreated, { actions: false }),
        normal(original, { actions: false }),
        'gatilhos, usuário e configurações iguais ao backup',
      );
      assert.match(recreated, /conhost\.exe/i);
      await assert.rejects(
        taskAction(name, project, 'recreate', { LMUP_T_BACKUP: backup }),
        /use -Mode apply/,
      );

      await shell(
        `Set-ScheduledTask -TaskName $env:LMUP_T_NAME -Action (New-ScheduledTaskAction -Execute 'notepad.exe') | Out-Null`,
        { LMUP_T_NAME: name },
      );
      const foreign = await exportTask(name);
      await assert.rejects(
        taskAction(name, project, 'apply'),
        // Só o trecho sem acentos: o PowerShell escreve no código de página do
        // console.
        /do sincronizador do LMUP/,
      );
      assert.equal(normal(await exportTask(name)), normal(foreign));
    });
  },
);
