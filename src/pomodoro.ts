export type PomodoroPhase = "work" | "short-break" | "long-break";

export interface PomodoroState {
	phase: PomodoroPhase;
	round: number; // 1-4
}

export const POMODORO_ROUNDS = 4;

export const PHASE_SECONDS: Record<PomodoroPhase, number> = {
	work: 1500,
	"short-break": 300,
	"long-break": 900
};

export function nextPhase(s: PomodoroState): PomodoroState {
	if (s.phase === "work") {
		return { phase: s.round >= POMODORO_ROUNDS ? "long-break" : "short-break", round: s.round };
	}
	if (s.phase === "short-break") return { phase: "work", round: s.round + 1 };
	return { phase: "work", round: 1 };
}

/** Qué cargar en el temporizador cuando el usuario sigue después de que terminó una fase. */
export function advancePomodoro(s: PomodoroState): { state: PomodoroState; seconds: number } {
	const state = nextPhase(s);
	return { state, seconds: PHASE_SECONDS[state.phase] };
}
