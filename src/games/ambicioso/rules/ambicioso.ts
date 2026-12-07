import { rollDice } from "../../../engine/random";
import type { GameDefinition, Person } from "../../../engine/types";
import { type ScoringPart, score } from "./score";

export type TargetMode = "reachOrPass" | "exact";

/** "app": the phone rolls the dice. "physical": real dice are rolled and each throw's points are typed in. */
export type DiceMode = "app" | "physical";

export interface AmbiciosoConfig {
  target: number;
  targetMode: TargetMode;
  /** Missing in games saved before physical dice existed: those used the app's dice. */
  dice?: DiceMode;
}

export const usesPhysicalDice = (config: AmbiciosoConfig): boolean => config.dice === "physical";

/** Points scored by a throw of physical dice: 0 (a bust) or a positive multiple of 50. */
export const isValidThrow = (points: number): boolean => Number.isInteger(points) && points >= 0 && points % 50 === 0;

export interface AmbiciosoPlayer extends Person {
  points: number;
  turns: number;
  bestTurn: number;
  busts: number;
  /** Taken out of an online game: keeps their points but no longer plays or wins. */
  removed?: boolean;
}

export interface Roll {
  faces: number[];
  scoring: boolean[];
  points: number;
  parts: ScoringPart[];
  /** Every rolled die scored ("hot dice"): the player gets all 4 dice back. */
  hotDice: boolean;
}

export type Phase = "handOff" | "rolled" | "busted" | "winner" | "ended";

export interface TurnEvent {
  round: number;
  playerId: string;
  type: "banked" | "bust" | "overshot" | "skipped";
  points: number; // points banked, or points lost
  total: number;
}

export interface AmbiciosoState {
  config: AmbiciosoConfig;
  /** In turn order; index 0 is the player who went first. */
  players: AmbiciosoPlayer[];
  turnIndex: number;
  round: number;
  phase: Phase;
  turnTotal: number;
  diceLeft: number;
  /** Faces already set aside this hand (shown dimmed). */
  keptDice: number[];
  lastRoll: Roll | null;
  /** Why the turn was lost, when phase === "busted". */
  lossReason: "bust" | "overshot" | null;
  lost: number;
  /** Someone reached the target: the current round is the last one. */
  finalRound: boolean;
  reachedBy: string | null;
  winners: string[];
  history: TurnEvent[];
  seed: number;
  rollNumber: number;
}

export type AmbiciosoAction =
  /** `faces` forces the result: used by tests and by the online server, which rolls the dice itself. */
  | { type: "ROLL"; faces?: number[] }
  /** Physical dice: the points the throw scored, typed in by the players; 0 is a bust. */
  | { type: "ENTER_THROW"; points: number }
  | { type: "BANK" }
  | { type: "PASS_TURN" }
  /** Online: the player in turn is not playing; the turn ends with no points. */
  | { type: "SKIP_TURN" }
  /** Online: a player leaves the game for good. */
  | { type: "REMOVE_PLAYER"; playerId: string }
  | { type: "END" };

export const DICE_COUNT = 4;

export function newState(people: Person[], config: AmbiciosoConfig, seed: number): AmbiciosoState {
  if (people.length < 2) throw new Error("Se necesitan al menos 2 players");
  return {
    config,
    players: people.map((p) => ({ ...p, points: 0, turns: 0, bestTurn: 0, busts: 0 })),
    turnIndex: 0,
    round: 1,
    phase: "handOff",
    turnTotal: 0,
    diceLeft: DICE_COUNT,
    keptDice: [],
    lastRoll: null,
    lossReason: null,
    lost: 0,
    finalRound: false,
    reachedBy: null,
    winners: [],
    history: [],
    seed,
    rollNumber: 0,
  };
}

export function reachesTarget(points: number, config: AmbiciosoConfig): boolean {
  return config.targetMode === "exact" ? points === config.target : points >= config.target;
}

/** Players still in the game with the highest score (there may be a tie). */
export function leaders(players: AmbiciosoPlayer[]): string[] {
  const active = players.filter((j) => !j.removed);
  const max = Math.max(...active.map((j) => j.points));
  return active.filter((j) => j.points === max).map((j) => j.id);
}

/** Next player still in the game, and whether reaching them starts a new round. */
function nextActive(e: AmbiciosoState): { next: number; closesRound: boolean } {
  let next = e.turnIndex;
  let closesRound = false;
  do {
    next = (next + 1) % e.players.length;
    if (next === 0) closesRound = true;
  } while (e.players[next].removed);
  return { next, closesRound };
}

function advanceTurn(e: AmbiciosoState): AmbiciosoState {
  const { next, closesRound } = nextActive(e);
  if (closesRound && e.finalRound) {
    return { ...e, phase: "winner", winners: leaders(e.players), turnTotal: 0 };
  }
  return {
    ...e,
    turnIndex: next,
    round: closesRound ? e.round + 1 : e.round,
    phase: "handOff",
    turnTotal: 0,
    diceLeft: DICE_COUNT,
    keptDice: [],
    lastRoll: null,
    lossReason: null,
    lost: 0,
    rollNumber: 0,
  };
}

function updateCurrentPlayer(e: AmbiciosoState, change: (j: AmbiciosoPlayer) => AmbiciosoPlayer): AmbiciosoPlayer[] {
  return e.players.map((j, i) => (i === e.turnIndex ? change(j) : j));
}

export function apply(e: AmbiciosoState, action: AmbiciosoAction): AmbiciosoState {
  const player = e.players[e.turnIndex];

  switch (action.type) {
    case "ROLL": {
      if (e.phase !== "handOff" && e.phase !== "rolled") return e;
      const n = e.diceLeft;
      const { faces, seed } = action.faces ? { faces: action.faces.slice(0, n), seed: e.seed } : rollDice(n, e.seed);
      const p = score(faces);

      const previous = e.lastRoll;
      const keptDice =
        e.phase === "handOff" || !previous || previous.hotDice
          ? []
          : [...e.keptDice, ...previous.faces.filter((_, i) => previous.scoring[i])];

      const used = p.scoring.filter(Boolean).length;
      const hotDice = p.points > 0 && used === n;
      const roll: Roll = { faces, scoring: p.scoring, points: p.points, parts: p.parts, hotDice };
      const base = {
        ...e,
        seed,
        keptDice,
        lastRoll: roll,
        rollNumber: e.rollNumber + 1,
      };

      return scoreThrow(e, base, p.points, n - used, hotDice);
    }

    case "ENTER_THROW": {
      if (!usesPhysicalDice(e.config) || !isValidThrow(action.points)) return e;
      if (e.phase !== "handOff" && e.phase !== "rolled") return e;
      const roll: Roll = { faces: [], scoring: [], points: action.points, parts: [], hotDice: false };
      const base = { ...e, keptDice: [], lastRoll: roll, rollNumber: e.rollNumber + 1 };
      return scoreThrow(e, base, action.points, DICE_COUNT, false);
    }

    case "BANK": {
      if (e.phase !== "rolled" || e.turnTotal <= 0) return e;
      const total = player.points + e.turnTotal;
      const reached = reachesTarget(total, e.config);
      const withPoints: AmbiciosoState = {
        ...e,
        players: updateCurrentPlayer(e, (j) => ({
          ...j,
          points: total,
          turns: j.turns + 1,
          bestTurn: Math.max(j.bestTurn, e.turnTotal),
        })),
        history: [...e.history, { round: e.round, playerId: player.id, type: "banked", points: e.turnTotal, total }],
        finalRound: e.finalRound || reached,
        reachedBy: e.reachedBy ?? (reached ? player.id : null),
      };
      return advanceTurn(withPoints);
    }

    case "PASS_TURN": {
      if (e.phase !== "busted") return e;
      return advanceTurn(e);
    }

    case "SKIP_TURN": {
      if (e.phase !== "handOff" && e.phase !== "rolled" && e.phase !== "busted") return e;
      if (e.phase === "busted") return advanceTurn(e);
      return advanceTurn({
        ...e,
        players: updateCurrentPlayer(e, (j) => ({ ...j, turns: j.turns + 1 })),
        history: [
          ...e.history,
          { round: e.round, playerId: player.id, type: "skipped", points: e.turnTotal, total: player.points },
        ],
      });
    }

    case "REMOVE_PLAYER": {
      if (e.phase === "winner" || e.phase === "ended") return e;
      const index = e.players.findIndex((j) => j.id === action.playerId);
      if (index < 0 || e.players[index].removed) return e;
      const players = e.players.map((j, i) => (i === index ? { ...j, removed: true } : j));
      const removed = { ...e, players };
      // With a single player left there is nobody to play against: they win.
      if (players.filter((j) => !j.removed).length < 2) {
        return { ...removed, phase: "winner", winners: leaders(players), turnTotal: 0 };
      }
      // Their turn ends on the spot, without a history entry: they are gone.
      return index === e.turnIndex ? advanceTurn(removed) : removed;
    }

    case "END":
      return { ...e, phase: "ended", winners: [] };
  }
}

/**
 * Adds a throw's points to the turn, or ends the turn when the throw busts
 * (no points) or, with an exact target, goes over it.
 */
function scoreThrow(
  e: AmbiciosoState,
  base: AmbiciosoState,
  points: number,
  diceLeft: number,
  hotDice: boolean,
): AmbiciosoState {
  const player = e.players[e.turnIndex];
  const newTurnTotal = e.turnTotal + points;
  const wentOver = e.config.targetMode === "exact" && player.points + newTurnTotal > e.config.target;

  if (points === 0 || wentOver) {
    const reason = points === 0 ? "bust" : "overshot";
    return {
      ...base,
      phase: "busted",
      lossReason: reason,
      lost: e.turnTotal,
      turnTotal: 0,
      players: updateCurrentPlayer(e, (j) => ({ ...j, turns: j.turns + 1, busts: j.busts + 1 })),
      history: [
        ...e.history,
        { round: e.round, playerId: player.id, type: reason, points: e.turnTotal, total: player.points },
      ],
    };
  }

  return { ...base, phase: "rolled", turnTotal: newTurnTotal, diceLeft: hotDice ? DICE_COUNT : diceLeft };
}

/** Points the player still needs to reach the target. */
export function pointsToTarget(e: AmbiciosoState, index = e.turnIndex): number {
  return Math.max(0, e.config.target - e.players[index].points);
}

/**
 * In the final round: points the player needs to win
 * (beat the leader; with an exact target, hit it exactly).
 */
export function pointsToWin(e: AmbiciosoState, index = e.turnIndex): number {
  const j = e.players[index];
  if (e.config.targetMode === "exact") return e.config.target - j.points;
  const max = Math.max(...e.players.map((x) => x.points));
  return Math.max(0, max - j.points + 1);
}

export const ambicioso: GameDefinition<AmbiciosoConfig, AmbiciosoState, AmbiciosoAction> = {
  id: "ambicioso",
  name: "Ambicioso",
  description: "Dice · 2+ players",
  players: { min: 2 },
  newState,
  apply,
};
