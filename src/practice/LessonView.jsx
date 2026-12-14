// A lesson in the card area (lessons.js): one page at a time, Back / Next. A page's keyboard cue is shown by
// the page (PracticePage passes it to PracticeKeys). On a "play" page the chord is listened for: played right,
// the page is ticked and Next lights up; Next is never locked, so a lesson can be read away from a keyboard.

import React, { useEffect, useRef, useState } from 'react';
import { startChordAttempt, chordAttemptStep } from '../app/session/judge';
import { getIntervalColor, getIntervalLabel } from '../labs/piano/intervals';
import { INTERVAL_WORDS } from './lessons';

/**
 * @param {object} props
 * @param {object} props.lesson - { pages, index, played: Set<number> }
 * @param {(index: number) => void} props.onIndex - go to a page
 * @param {(page: object) => void} props.onPassed - a page done (its id is taught)
 * @param {() => void} props.onFinish - after the last page
 * @param {() => void} props.onLeave - stop for now
 * @param {(index: number) => void} props.onPlayed - the play page's chord was played right
 * @param {object} props.stream - noteStream
 */
export default function LessonView({ lesson, onIndex, onPassed, onFinish, onLeave, onPlayed, stream }) {
    const page = lesson.pages[lesson.index];
    const last = lesson.index === lesson.pages.length - 1;
    const played = lesson.played.has(lesson.index);
    const attempt = useRef(null);
    const [miss, setMiss] = useState(false);

    useEffect(() => {
        setMiss(false);
        attempt.current = null;
        if (page.kind !== 'play') return undefined;
        return stream.subscribe((e) => {
            let a = attempt.current;
            if (!a || a.result) { if (e.type !== 'on') return; a = startChordAttempt(page.target); }
            a = chordAttemptStep(a, e);
            attempt.current = a;
            if (a.result) { setMiss(!a.result.ok); if (a.result.ok) onPlayed(lesson.index); }
        });
    }, [lesson.index, page, stream]); // eslint-disable-line react-hooks/exhaustive-deps

    const next = () => { onPassed(page); if (last) onFinish(); else onIndex(lesson.index + 1); };
    // the items of this lesson, for the dots along the top
    const steps = lesson.pages.map((p, i) => ({ i, kind: p.kind }));

    return (
        <div className={`pr-card lesson${played ? ' ok' : miss ? ' miss' : ''}`}>
            <div className="pr-lesson-top">
                <span className="pr-eyebrow">{page.eyebrow}</span>
                <span className="pr-steps">{steps.map((s) => <i key={s.i} className={`${s.kind}${s.i === lesson.index ? ' now' : s.i < lesson.index ? ' done' : ''}`} />)}</span>
            </div>
            <div className={`pr-prompt${page.title.length > 22 ? ' long' : ''}`}>{page.title}</div>
            {page.subtitle && <div className="pr-sub">{page.subtitle}</div>}
            {page.notes && (
                <ul className="pr-notes">
                    {page.notes.map((n) => (
                        <li key={n.role}>
                            <b style={{ background: getIntervalColor(n.offset) }}>{getIntervalLabel(n.offset)}</b>
                            <span className="pr-notename">{n.name}</span>
                            <span>the {n.role}{n.offset ? `: ${INTERVAL_WORDS[n.offset % 12] ?? `${n.offset} half steps`} above the root (${n.offset} half steps)` : ''}</span>
                        </li>
                    ))}
                </ul>
            )}
            <div className="pr-lesson-text">{page.lines.map((l) => <p key={l}>{l}</p>)}</div>
            {page.kind === 'play' && <div className={`pr-result${played ? '' : ' waiting'}`}><strong>{played ? 'Right' : miss ? 'Not quite: try again, the keys are lit' : 'Listening…'}</strong></div>}
            <div className="pr-actions">
                <button onClick={() => onIndex(lesson.index - 1)} disabled={lesson.index === 0}>Back</button>
                <button className={page.kind !== 'play' || played ? 'primary' : ''} onClick={next}>{last ? 'Done: practise them' : page.kind === 'play' && !played ? 'Skip playing it' : 'Next'}</button>
                <button className="small pr-leave" onClick={onLeave}>Stop for now</button>
            </div>
        </div>
    );
}
