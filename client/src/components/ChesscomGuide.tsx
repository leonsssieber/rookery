import { useState } from "react";

/**
 * Step-by-step help for proving a chess.com account is yours: the code goes into the
 * Location field of the chess.com profile settings. The picture is a simplified drawing
 * of that form (English labels), not a screenshot of chess.com.
 */
export function ChesscomGuide({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return (
    <div className="cc-guide">
      <ol className="cc-steps">
        <li>
          <span>Copy your code</span>
          <span className="cc-code"><code>{code}</code><button className="btn btn-sm" onClick={copy}>{copied ? "Copied" : "Copy"}</button></span>
        </li>
        <li>
          <span>Open <a href="https://www.chess.com/settings" target="_blank" rel="noreferrer">chess.com/settings</a></span>
        </li>
        <li>
          <span>Scroll to <strong>Details</strong> and paste the code into <strong>Location</strong>. Not the short status box under your name: we can't read that one.</span>
        </li>
        <li><span>Scroll down and press <strong>Save</strong>.</span></li>
        <li><span>Come back here and press <strong>Verify</strong>. chess.com can take a few minutes to update. Afterwards you can delete the code again.</span></li>
      </ol>

      <figure className="cc-figure" aria-label="Where the Location field is">
        <div className="cc-form" aria-hidden="true">
          <div className="cc-title">Details</div>
          <div className="cc-row"><span>Username</span><i className="cc-val">your-name</i></div>
          <div className="cc-row"><span>First Name</span><i /></div>
          <div className="cc-row"><span>Last Name</span><i /></div>
          <div className="cc-row hl"><span>Location</span><i className="cc-val">{code}</i><b>Paste here</b></div>
          <div className="cc-row"><span>Country</span><i className="cc-val sel">▾</i></div>
          <div className="cc-row"><span>Language</span><i className="cc-val sel">▾</i></div>
        </div>
        <figcaption className="small muted">Simplified drawing of the chess.com profile settings. The labels follow your chess.com language; in German, Location is <em>Standort</em>.</figcaption>
      </figure>
    </div>
  );
}
