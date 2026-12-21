// What a tool (or the editor) says once it has saved: the name, and ways to open, share or find it.
// A file of its own, so the editor does not load every tool to show it.

import { useState } from "react";
import { BookOpen, ExternalLink, FolderOpen, Share2 } from "lucide-react";
import { openOutput, revealOutput, shareOutput } from "../convert/native";
import type { Saved } from "../convert/queue";
import type { DocRef } from "../files/docRef";
import { useT } from "../i18n";
import { isAndroid } from "../platform";
import { OPEN_DOC } from "../shell/events";
import { ICON } from "../shell/icons";

/** Saved results with open / show in folder (PC) / share (phone). */
export function Results({ saved, mime = "application/pdf" }: { saved: Saved[]; mime?: string }) {
  const t = useT();
  // A result that moved or has no app to open it says so, instead of a button that does nothing.
  const [failed, setFailed] = useState(false);
  if (!saved.length) return null;
  const err = () => setFailed(true);
  return (
    <div className="tool-results" role="status">
      <span className="tool-results-text">
        {failed ? t.actionFailed : saved.length === 1 ? t.savedAs(saved[0].name) : t.savedParts(saved.length)}
      </span>
      {mime === "application/pdf" ? (
        <>
          {/* A PDF opens here, in Waraq's reader; the icon beside it hands it to another app. */}
          <button className="btn btn-ghost btn-sm" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_DOC, { detail: savedRef(saved[0]) }))}>
            <BookOpen size={ICON.sm} />
            {saved.length > 1 ? t.openFirstPart : t.openInWaraq}
          </button>
          <button className="icon-btn" aria-label={t.openWithApp} title={t.openWithApp} onClick={() => openOutput(saved[0], mime).catch(err)}>
            <ExternalLink size={ICON.sm} />
          </button>
        </>
      ) : (
        <button className="btn btn-ghost btn-sm" onClick={() => openOutput(saved[0], mime).catch(err)}>
          <ExternalLink size={ICON.sm} />
          {saved.length > 1 ? t.openFirstPart : t.openFile}
        </button>
      )}
      {isAndroid() ? (
        <button className="icon-btn" aria-label={t.share} title={t.share} onClick={() => shareOutput(saved[0], mime).catch(err)}>
          <Share2 size={ICON.sm} />
        </button>
      ) : (
        <button className="icon-btn" aria-label={t.showInFolder} title={t.showInFolder} onClick={() => revealOutput(saved[0]).catch(err)}>
          <FolderOpen size={ICON.sm} />
        </button>
      )}
    </div>
  );
}

const savedRef = (s: Saved): DocRef => (s.uri ? { kind: "uri", uri: s.uri } : { kind: "path", path: s.path });
