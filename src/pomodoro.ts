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

/** Ancho del panel calendario: dos columnas con temporizador, una sola sin él. */
export function calendarPanelWidth(timerEnabled: boolean): number {
	return timerEnabled ? 480 : 260;
}

/** Clave i18n de la etiqueta del botón principal del temporizador. */
export function timerButtonLabelKey(s: {
	running: boolean;
	seconds: number;
	finished: boolean;
	pomodoro: boolean;
}): string {
	if (s.running) return "notch.calendar.pause";
	if (s.seconds > 0) return "notch.calendar.resume";
	if (s.finished) return s.pomodoro ? "notch.pomodoro.next" : "notch.calendar.restart";
	return "notch.calendar.start";
}
