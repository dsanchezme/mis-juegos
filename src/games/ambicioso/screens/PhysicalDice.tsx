import { useState } from "react";
import { fmt, useT } from "../../../i18n";
import { type AmbiciosoState, isValidThrow } from "../rules/ambicioso";
import { CurrentPlayer, FinalRoundNotice } from "./GameScreen";

/** Throws people score most often, as one-tap shortcuts. */
export const QUICK_THROWS = [50, 100, 150, 200, 250, 300, 400, 500, 1000];

interface TurnProps {
  e: AmbiciosoState;
  /** Points scored by a throw of the real dice; 0 is a bust. */
  enterThrow: (points: number) => void;
  /** Banks the turn; `pending` points still in the box are added first. */
  bank: (pending: number) => void;
}

/** A turn played with real dice: the players type in the points, the app keeps the score. */
export function PhysicalTurn({ e, enterThrow, bank }: TurnProps) {
  const t = useT();
  const a = t.ambicioso;
  const [value, setValue] = useState("");
  const j = e.players[e.turnIndex];
  const points = value === "" ? Number.NaN : Number(value);
  const valid = isValidThrow(points) && points > 0;
  const pending = valid ? points : 0;
  const total = j.points + e.turnTotal;
  const bankTotal = e.turnTotal + pending;
  const onTarget = e.config.targetMode === "exact" && total === e.config.target;
  const reaches = e.config.targetMode === "reachOrPass" && total >= e.config.target && !e.finalRound;

  const add = () => {
    if (!valid) return;
    enterThrow(points);
    setValue("");
  };

  return (
    <>
      <CurrentPlayer e={e} extra={e.rollNumber > 0 && <span className="pill">{a.rollN(e.rollNumber)}</span>} />
      <FinalRoundNotice e={e} />
      <div className="column center" style={{ textAlign: "center", gap: 2 }}>
        <span className="lbl">{a.turnTotal}</span>
        <span className="big">{fmt(e.turnTotal)}</span>
        <span className="dim" style={{ fontSize: 14 }}>
          {a.ifYouBank(fmt(j.points), fmt(total))}
        </span>
        {e.turnTotal > 0 && onTarget && <span style={{ color: "var(--gold)", fontWeight: 700 }}>{a.exactHit}</span>}
        {e.turnTotal > 0 && reaches && <span style={{ color: "var(--gold)", fontWeight: 700 }}>{a.reachesTarget}</span>}
        {e.config.targetMode === "exact" && !onTarget && (
          <span className="dim" style={{ fontSize: 13 }}>
            {a.exactMissing(fmt(e.config.target - total))}
          </span>
        )}
      </div>

      <span className="lbl">{a.throwPrompt}</span>
      <div className="chips">
        {QUICK_THROWS.map((p) => (
          <button
            type="button"
            key={p}
            className={`chip mono ${points === p ? "on" : ""}`}
            onClick={() => setValue(String(p))}
          >
            {fmt(p)}
          </button>
        ))}
      </div>
      <form
        className="row"
        onSubmit={(ev) => {
          ev.preventDefault();
          add();
        }}
      >
        <input
          className="field mono"
          type="number"
          inputMode="numeric"
          step={50}
          min={50}
          aria-label={a.throwPoints}
          placeholder={a.throwPoints}
          value={value}
          onChange={(ev) => setValue(ev.target.value)}
        />
        <button className="btn pri small" type="submit" disabled={!valid}>
          {valid ? a.addThrow(fmt(points)) : a.addThrowEmpty}
        </button>
      </form>
      <span className="dim" style={{ fontSize: 13, color: value !== "" && !valid ? "var(--bust)" : undefined }}>
        {value !== "" && !valid ? a.invalidThrow : a.throwHint}
      </span>

      <span className="grow" />
      <div className="column">
        {bankTotal > 0 && (
          <button
            type="button"
            className={`btn ${onTarget || !valid ? "pri" : "sec"}`}
            onClick={() => {
              bank(pending);
              setValue("");
            }}
          >
            {a.bank(fmt(bankTotal))}
          </button>
        )}
        <button type="button" className="btn danger-outlined" onClick={() => enterThrow(0)}>
          🍲 {a.enterBust}
        </button>
      </div>
    </>
  );
}

/** The turn was lost: a bust, or the throw went over an exact target. */
export function PhysicalBusted({ e, passTurn }: { e: AmbiciosoState; passTurn: () => void }) {
  const t = useT();
  const a = t.ambicioso;
  const j = e.players[e.turnIndex];
  const thrown = e.lastRoll?.points ?? 0;
  const next = (e.turnIndex + 1) % e.players.length;
  const isLast = e.finalRound && next === 0;
  const overshot = e.lossReason === "overshot";
  return (
    <>
      <CurrentPlayer e={e} />
      <span className="grow" />
      {!overshot && (
        <div className="pot center" style={{ textAlign: "center" }} aria-hidden="true">
          🍲
        </div>
      )}
      <h1 style={{ textAlign: "center", fontSize: 44, color: "var(--bust)" }}>{overshot ? a.overshot : a.bust}</h1>
      {e.lost > 0 && (
        <div className="struck" style={{ textAlign: "center" }}>
          {fmt(e.lost)}
        </div>
      )}
      <p className="dim" style={{ textAlign: "center", margin: 0 }}>
        {overshot
          ? a.overshotBodyPhysical(fmt(j.points), fmt(e.lost), fmt(thrown), fmt(j.points + e.lost + thrown), j.name)
          : a.bustBodyPhysical(j.name, fmt(j.points))}
      </p>
      <span className="grow" />
      <button type="button" className="btn danger" onClick={passTurn}>
        {isLast ? a.seeWinner : a.passTurn(e.players[next].name)}
      </button>
    </>
  );
}
