import { t } from '../i18n';

// A job of fixed host OS steps, run as one shell script over SSH: every step reports its start and
// exit code on a marked line, so the browser can show each step's progress and the output between.

const MARK = '@@obui';

export interface HostStep<S extends string> {
  step: S;
  command: string;
  // also runs after a failed step (e.g. starting the engine again)
  always?: boolean;
}

const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

export const hostStepsScript = <S extends string>(steps: HostStep<S>[]): string =>
  [
    // a dropped connection must not stop the job half way
    "trap '' HUP PIPE",
    'obui_ok=1',
    'obui_step() {',
    `  if [ "$obui_ok" != 1 ] && [ "$2" != always ]; then echo "${MARK} skip $1"; return; fi`,
    `  echo "${MARK} step $1"`,
    '  sh -c "$3" </dev/null 2>&1',
    '  code=$?',
    `  echo "${MARK} done $1 $code"`,
    '  [ "$code" = 0 ] || obui_ok=0',
    '}',
    ...steps.map(({ step, always, command }) => `obui_step ${step} ${always ? 'always' : 'once'} ${quote(command)}`),
    `echo "${MARK} result $obui_ok"`,
  ].join('\n');

export type HostStepEvent<S extends string> =
  | { type: 'step'; step: S }
  | { type: 'done'; step: S; code: number }
  | { type: 'skip'; step: S }
  | { type: 'result'; ok: boolean }
  | { type: 'output'; line: string }
  | { type: 'error'; message: string }
  | { type: 'end' }
  | { type: 'ping' };

export const parseHostStepLine = <S extends string>(
  line: string,
  isStep: (value: string) => value is S,
): HostStepEvent<S> | undefined => {
  if (!line.startsWith(`${MARK} `)) return line.trim() ? { type: 'output', line } : undefined;
  const [, kind, step, code] = line.split(' ');
  if (kind === 'result') return { type: 'result', ok: step === '1' };
  if (!isStep(step)) return { type: 'output', line };
  if (kind === 'step') return { type: 'step', step };
  if (kind === 'skip') return { type: 'skip', step };
  if (kind === 'done') return { type: 'done', step, code: Number(code) };
  return { type: 'output', line };
};

export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped';

export interface HostStepsState<S extends string> {
  steps: { step: S; status: StepStatus }[];
  output: string[];
  ok?: boolean;
  error?: string;
  finished: boolean;
}

export const initialStepsState = <S extends string>(steps: S[]): HostStepsState<S> => ({
  steps: steps.map((step) => ({ step, status: 'pending' })),
  output: [],
  finished: false,
});

export const applyStepEvent = <S extends string>(
  state: HostStepsState<S>,
  event: HostStepEvent<S>,
  labels: Record<S, string>,
): HostStepsState<S> => {
  const set = (step: S, status: StepStatus) => ({
    ...state,
    steps: state.steps.map((entry) => (entry.step === step ? { ...entry, status } : entry)),
  });
  switch (event.type) {
    case 'step':
      return set(event.step, 'running');
    case 'done':
      return {
        ...set(event.step, event.code === 0 ? 'done' : 'failed'),
        output:
          event.code === 0
            ? state.output
            : [...state.output, t('%{step}: exit code %{code}', { step: labels[event.step], code: event.code })],
      };
    case 'skip':
      return set(event.step, 'skipped');
    case 'result':
      return { ...state, ok: event.ok };
    case 'output':
      return { ...state, output: [...state.output, event.line] };
    case 'error':
      return { ...state, error: event.message, finished: true };
    case 'end':
      return { ...state, finished: true, ok: state.ok ?? false };
    default:
      return state;
  }
};

/** Share of the steps that have finished (done, failed or skipped), 0-100. */
export const stepsProgress = (state: HostStepsState<string>): number => {
  const total = state.steps.length;
  const finished = state.steps.filter((entry) => entry.status !== 'pending' && entry.status !== 'running').length;
  return total ? Math.round((finished / total) * 100) : 0;
};
