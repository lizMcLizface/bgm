// The guitar or bass input in the scale card: connect, device, channel, and what is being heard.

import React, { useEffect, useState } from 'react';
import { Choice } from './Choice.jsx';

/** The level and the note heard now, asked of the engine a few times a second. */
function Heard({ engine, channel, names }) {
    const [now, setNow] = useState({ level: 0, note: null });
    useEffect(() => {
        const id = setInterval(() => {
            const s = engine.current?.state;
            if (!s) return;
            const { left, right } = s.meters, hold = channel === 'right' ? right.hold : channel === 'sum' ? Math.max(left.hold, right.hold) : left.hold;
            const level = hold > 0 ? Math.round(Math.max(0, Math.min(1, (20 * Math.log10(hold) + 60) / 60)) * 50) / 50 : 0, note = s.note?.midi ?? null;
            setNow((n) => (n.level === level && n.note === note ? n : { level, note }));
        }, 80);
        return () => clearInterval(id);
    }, [engine, channel]);
    return <>
        <span className="pr-level" title="Input level"><i style={{ width: `${now.level * 100}%` }} /></span>
        <b className="pr-heard">{now.note == null ? '–' : names[((now.note % 12) + 12) % 12]}</b>
    </>;
}

export default function InputBar({ input, instrument, names }) {
    const { status, error, devices, deviceId, channel } = input;
    return (
        <div className="pr-inputbar">
            {status === 'on' ? <button type="button" onClick={input.disconnect}>Disconnect</button>
                : <button type="button" className="primary" disabled={status === 'starting'} onClick={input.connect}>{status === 'starting' ? 'Connecting…' : `Connect ${instrument}`}</button>}
            {status === 'on' && <>
                {devices.length > 1 && <select value={deviceId} aria-label="Input device" onChange={(e) => input.pick({ deviceId: e.target.value })}>
                    <option value="">Default input</option>
                    {devices.filter((d) => d.id && d.id !== 'default').map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>}
                <Choice label="Channel" value={channel} options={[['left', 'Left'], ['right', 'Right'], ['sum', 'Both']]} onChange={(v) => input.pick({ channel: v })} title="The interface input the instrument is plugged into" />
                <Heard engine={input.engine} channel={channel} names={names} />
            </>}
            {error && <span className="pr-input-error">{error}</span>}
            {!error && status !== 'on' && <small className="pr-muted">Through an audio interface or a microphone. With a microphone, use headphones: it would hear the click. The detector is tuned on <a href="/input/">/input</a>.</small>}
        </div>
    );
}
