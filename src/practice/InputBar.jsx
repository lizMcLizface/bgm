// The guitar or bass input: on the card, a button to connect it, then its level and the note heard (InputChip);
// among the settings below, the device and channel (InputBar).

import React, { useEffect, useState } from 'react';
import { Choice } from './Choice.jsx';

/** The level and the note heard now, asked of the engine a few times a second. */
function Heard({ engine, channel, names }) {
    const [now, setNow] = useState({ level: 0, note: null, asleep: false });
    useEffect(() => {
        const id = setInterval(() => {
            const s = engine.current?.state;
            if (!s) return;
            const { left, right } = s.meters, hold = channel === 'right' ? right.hold : channel === 'sum' ? Math.max(left.hold, right.hold) : left.hold;
            const level = hold > 0 ? Math.round(Math.max(0, Math.min(1, (20 * Math.log10(hold) + 60) / 60)) * 50) / 50 : 0, note = s.note?.midi ?? null, asleep = engine.current.context?.state === 'suspended';
            setNow((n) => (n.level === level && n.note === note && n.asleep === asleep ? n : { level, note, asleep }));
        }, 80);
        return () => clearInterval(id);
    }, [engine, channel]);
    if (now.asleep) return <span className="pr-asleep">Click anywhere to start listening</span>;
    return <>
        <span className="pr-meter" title="Input level"><i style={{ width: `${now.level * 100}%` }} /></span>
        <b className="pr-heard">{now.note == null ? '–' : names[((now.note % 12) + 12) % 12]}</b>
    </>;
}

export function InputChip({ input, instrument, names }) {
    const { status, error, channel } = input;
    return (
        <div className="pr-inputchip">
            {status === 'on' ? input.tuning ? <span className="pr-asleep tuning">Tuning, not judged</span> : <Heard engine={input.engine} channel={channel} names={names} />
                : <button type="button" className="primary" disabled={status === 'starting'} onClick={input.connect}>{status === 'starting' ? 'Connecting…' : `Connect ${instrument}`}</button>}
            {status === 'on' && <button type="button" className={`small${input.view ? ' on' : ''}`} aria-pressed={!!input.view} onClick={() => input.pick({ view: !input.view })} title="Tuner, pitch, the notes in the sound and the detector's settings, under the neck">{input.view ? 'Hide input' : 'Show input'}</button>}
            {error && <span className="pr-input-error">{error}</span>}
        </div>
    );
}

export default function InputBar({ input }) {
    const { status, devices, deviceId, channel } = input;
    return (
        <div className="pr-inputbar">
            {status === 'on' && <>
                {devices.length > 1 && <label className="pr-choice"><em>Device</em><select value={deviceId} aria-label="Input device" onChange={(e) => input.pick({ deviceId: e.target.value })}>
                    <option value="">Default input</option>
                    {devices.filter((d) => d.id && d.id !== 'default').map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select></label>}
                <Choice label="Channel" value={channel} options={[['left', 'Left'], ['right', 'Right'], ['sum', 'Both']]} onChange={(v) => input.pick({ channel: v })} title="The interface input the instrument is plugged into" />
                <button type="button" className="small" onClick={input.disconnect}>Disconnect</button>
            </>}
            {status !== 'on' && <small className="pr-muted">Through an audio interface or a microphone. With a microphone, use headphones: it would hear the click. The detector is tuned on <a href="/input/">/input</a>.</small>}
        </div>
    );
}
