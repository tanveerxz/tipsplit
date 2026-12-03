import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TESTED_PAY_VERSION = '0.17.0';

export interface AgenticRuntime {
  cwd: string;
  env: NodeJS.ProcessEnv;
  inputIsTTY: boolean;
  outputIsTTY: boolean;
}

export interface AgenticCommand {
  args: string[];
  env: NodeJS.ProcessEnv;
  file: string;
}

export interface AgenticDependencies {
  launch(command: AgenticCommand, cwd: string): Promise<number>;
  readVersion(command: AgenticCommand, cwd: string): string;
  write(message: string): void;
}

function configured(value: string | undefined): boolean {
  return value !== undefined && value.trim() !== '';
}

export function createAgenticCommand(runtime: AgenticRuntime): AgenticCommand {
  if (!runtime.inputIsTTY || !runtime.outputIsTTY)
    throw new Error('Run agentic payments in an interactive terminal so pay can ask for approval.');

  const override = Object.entries(runtime.env).find(
    ([name, value]) =>
      configured(value) && (name === 'CI' || name === 'NO_DNA' || name.startsWith('PAY_')),
  );
  if (override)
    throw new Error(`Unset ${override[0]} before starting the sandbox payment session.`);

  return {
    file: 'pay',
    args: ['--sandbox', '--x402', 'codex'],
    env: { ...runtime.env },
  };
}

function installedVersion(command: AgenticCommand, cwd: string): string {
  const result = spawnSync(command.file, ['--version'], {
    cwd,
    encoding: 'utf8',
    env: command.env,
    shell: false,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Could not read the installed pay version.');
  const match = /^pay (\d+\.\d+\.\d+)\s*$/.exec(result.stdout);
  if (!match) throw new Error('The installed pay command returned an unexpected version.');
  return match[1] ?? '';
}

function launchProcess(command: AgenticCommand, cwd: string): Promise<number> {
  return new Promise((resolveExit, reject) => {
    const child = spawn(command.file, command.args, {
      cwd,
      env: command.env,
      shell: false,
      stdio: 'inherit',
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`pay stopped after signal ${signal}`));
      else resolveExit(code ?? 1);
    });
  });
}

const DEFAULT_DEPENDENCIES: AgenticDependencies = {
  launch: launchProcess,
  readVersion: installedVersion,
  write: console.log,
};

export async function runAgentic(
  runtime: AgenticRuntime,
  dependencies: AgenticDependencies = DEFAULT_DEPENDENCIES,
): Promise<void> {
  const command = createAgenticCommand(runtime);
  const version = dependencies.readVersion(command, runtime.cwd);
  if (version !== TESTED_PAY_VERSION)
    throw new Error(
      `Expected pay ${TESTED_PAY_VERSION}, found ${version}. Check current pay.sh docs before continuing.`,
    );

  dependencies.write('Starting pay.sh with a separate ephemeral sandbox wallet.');
  dependencies.write('Protocol: x402. Network: hosted Surfpool sandbox. Real funds: none.');
  dependencies.write('Review and approve every quoted payment in the interactive pay session.');
  const code = await dependencies.launch(command, runtime.cwd);
  if (code !== 0) throw new Error(`pay exited with code ${code}`);
}

function isMain(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && resolve(entry) === resolve(fileURLToPath(import.meta.url));
}

if (isMain())
  await runAgentic({
    cwd: process.cwd(),
    env: process.env,
    inputIsTTY: process.stdin.isTTY === true,
    outputIsTTY: process.stdout.isTTY === true,
  }).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Agentic payment launcher failed.');
    process.exitCode = 1;
  });
