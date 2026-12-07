import React, { useEffect, useMemo, useRef, useState } from 'react';
import '@dspa-nightingale/nightingale-structure';

// The opener owns the experiment controls. This window owns its Mol* canvas.
export default function ViewerPopup() {
    // The first state message supplies the protein and structure IDs needed to mount the viewer.
    const [state, setState] = useState(null);
    // These refs keep the same port and DOM element accessible to callbacks across renders.
    const portRef = useRef(null);
    const structureRef = useRef(null);
    const acknowledged = useRef(false);

    // Connect once per popup. The opener sends a MessagePort that stays in use across protein changes.
    useEffect(() => {
        const opener = window.opener;
        if (!opener) return undefined;
        const origin = window.location.origin;
        const connect = (event) => {
            // Accept a port only from the same-origin window that opened this popup.
            if (event.origin !== origin || event.source !== opener ||
                event.data?.type !== 'viewer-connect' || !event.ports[0]) return;
            window.removeEventListener('message', connect);
            const port = event.ports[0];
            portRef.current = port;
            port.onmessage = ({ data }) => {
                if (data.type === 'state') setState(data);
                if (data.type === 'highlight') {
                    // A track hover can arrive after a protein switch. Apply it only to its own model.
                    setState(current => current && current.proteinAccession === data.proteinAccession &&
                        current.structureId === data.structureId ? { ...current, highlight: data.value } : current);
                }
            };
        };
        const close = () => {
            portRef.current?.postMessage({ type: 'closing' });
            portRef.current?.close();
            portRef.current = null;
        };
        window.addEventListener('message', connect);
        window.addEventListener('pagehide', close);
        // Advertise readiness after installing the listener so an immediate reply can be received.
        opener.postMessage({ type: 'viewer-ready' }, origin);
        return () => {
            window.removeEventListener('message', connect);
            window.removeEventListener('pagehide', close);
            close();
        };
    }, []);

    const proteinAccession = state?.proteinAccession;
    const structureId = state?.structureId;
    // The custom element reads JSON attributes. Reuse the strings when only the highlight changes.
    const lipScores = useMemo(() => JSON.stringify(state?.lipScores), [state?.lipScores]);
    const activeSites = useMemo(() => JSON.stringify(state?.activeSiteRanges), [state?.activeSiteRanges]);
    // Bind these events to the current model so the main page can match them to its sequence tracks.
    useEffect(() => {
        const structure = structureRef.current;
        if (!structure) return undefined;
        document.title = `${proteinAccession} · ${structureId} | 3D DynaProt viewer`;
        const sendHighlight = ({ detail }) => {
            if (typeof detail?.highlight === 'string') {
                // A residue click updates both the popup's React state and the main page's tracks.
                setState(current => ({ ...current, highlight: detail.highlight }));
                portRef.current?.postMessage({ type: 'highlight', proteinAccession, structureId, value: detail.highlight });
            }
        };
        const sendConfidence = ({ detail }) => {
            if (detail?.proteinAccession === proteinAccession && detail.structureId === structureId) {
                portRef.current?.postMessage({ type: 'plddt-change', ...detail });
            }
        };
        structure.addEventListener('change', sendHighlight);
        structure.addEventListener('plddt-change', sendConfidence);
        // Lit may publish its first confidence event before React attaches the listeners.
        sendConfidence({ detail: structure.plddtData });
        let active = true;
        // Lit resolves updateComplete after rendering the element. Acknowledge once so the
        // opener can hide its inline viewer. Cleanup cancels an acknowledgement for a stale render.
        structure.updateComplete.then(() => {
            if (active && !acknowledged.current) {
                portRef.current?.postMessage({ type: 'viewer-connected' });
                acknowledged.current = true;
            }
        });
        return () => {
            active = false;
            structure.removeEventListener('change', sendHighlight);
            structure.removeEventListener('plddt-change', sendConfidence);
        };
    }, [proteinAccession, structureId]);

    if (!state) return <p role="status">{window.opener ? 'Connecting to protein viewer…' : 'Open this window with the protein viewer’s Undock button.'}</p>;
    return (
        <nightingale-structure
            ref={structureRef}
            style={{ position: 'fixed', inset: 0, display: 'block', '--custom-structure-height': '100%' }}
            protein-accession={proteinAccession}
            structure-id={structureId}
            color-by={state.colorBy}
            highlight-color={state.highlightColor}
            lipscore-array={lipScores}
            active-site-ranges={activeSites}
            highlight={state.highlight || undefined}
        />
    );
}
