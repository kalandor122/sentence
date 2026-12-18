import { Check, Clipboard, ExternalLink, Github, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  pollGitHubDeviceFlow,
  startGitHubDeviceFlow,
} from "../lib/tauri";
import type { GitHubAccount, GitHubDeviceStart } from "../lib/types";
import Modal from "./Modal";

interface GitHubAuthDialogProps {
  open: boolean;
  onClose: () => void;
  onConnected: (token: string, account: GitHubAccount) => void;
}

type Phase = "idle" | "starting" | "waiting" | "connected";

export default function GitHubAuthDialog({
  open,
  onClose,
  onConnected,
}: GitHubAuthDialogProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [device, setDevice] = useState<GitHubDeviceStart | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const polling = useRef(false);
  const mounted = useRef(true);
  // Callbacks are read through refs so a parent re-render cannot tear down
  // and restart the poll timer before it fires.
  const onCloseRef = useRef(onClose);
  const onConnectedRef = useRef(onConnected);
  onCloseRef.current = onClose;
  onConnectedRef.current = onConnected;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setPhase("idle");
      setDevice(null);
      setMessage(null);
      setCopied(false);
      setElapsed(0);
    }
  }, [open]);

  // Show a ticking clock so a stalled sign-in is visibly still alive, and
  // stop polling once the one-time code GitHub issued has expired.
  useEffect(() => {
    if (phase !== "waiting" || !device) return;
    setElapsed(0);
    const expiresAt = Date.now() + device.expiresIn * 1000;
    const ticker = window.setInterval(() => {
      if (Date.now() >= expiresAt) {
        window.clearInterval(ticker);
        setPhase("idle");
        setDevice(null);
        setMessage("The sign-in code expired. Start again to get a new code.");
        return;
      }
      setElapsed((current) => current + 1);
    }, 1000);
    return () => window.clearInterval(ticker);
  }, [device, phase]);

  useEffect(() => {
    if (!open || phase !== "waiting" || !device) return;
    let cancelled = false;
    let timer: number | undefined;
    // GitHub asks for at least `interval` seconds between polls; a hair of
    // slack keeps an early-firing timer from tripping slow_down.
    let delay = (Math.max(device.interval, 5) + 0.5) * 1000;
    const schedule = () => {
      if (!cancelled) timer = window.setTimeout(() => void poll(), delay);
    };
    const poll = async () => {
      if (cancelled || polling.current) return;
      polling.current = true;
      try {
        const result = await pollGitHubDeviceFlow(device.deviceCode);
        if (cancelled || !mounted.current) return;
        if (result.status === "connected" && result.token && result.account) {
          setPhase("connected");
          setMessage(`Connected as ${result.account.login}.`);
          onConnectedRef.current(result.token, result.account);
          window.setTimeout(() => onCloseRef.current(), 650);
          return;
        }
        if (result.status === "error") {
          setPhase("idle");
          setDevice(null);
          setMessage(result.message ?? "GitHub authorization failed.");
          return;
        }
        // slow_down means GitHub wants us to back off: the device flow spec
        // requires adding 5 seconds to the interval for every slow_down.
        if (result.status === "slow_down") delay = Math.min(delay + 5000, 60000);
      } catch (error) {
        // A transient network error should not throw the user out of the
        // waiting screen — show it and let the next tick try again.
        if (cancelled || !mounted.current) return;
        setMessage(error instanceof Error ? error.message : String(error));
      } finally {
        polling.current = false;
      }
      schedule();
    };
    schedule();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [device, open, phase]);

  const begin = async () => {
    setPhase("starting");
    setMessage(null);
    try {
      const started = await startGitHubDeviceFlow();
      if (!mounted.current) return;
      setDevice(started);
      setPhase("waiting");
    } catch (error) {
      setPhase("idle");
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Modal
      open={open}
      title="Connect GitHub"
      description="Sentence opens GitHub in your browser. No password is entered inside the application."
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={onClose}>
            {phase === "waiting" ? "Cancel" : "Close"}
          </button>
          {phase === "idle" ? (
            <button className="primary-button" type="button" onClick={() => void begin()}>
              <Github size={15} />
              Continue in browser
            </button>
          ) : null}
          {phase === "waiting" && device ? (
            <a className="primary-button" href={device.verificationUri} target="_blank" rel="noreferrer">
              <ExternalLink size={15} />
              Open GitHub
            </a>
          ) : null}
        </>
      }
    >
      <div className="github-auth-stage">
        <span className={`github-auth-mark ${phase}`}>
          {phase === "starting" || phase === "waiting" ? <LoaderCircle className="spin" size={26} /> : phase === "connected" ? <Check size={26} /> : <Github size={26} />}
        </span>
        <div>
          <h3>{phase === "connected" ? "GitHub connected" : "Sign in with GitHub"}</h3>
          <p>
            {phase === "waiting"
              ? "GitHub opened in your browser. Enter the one-time code below to finish signing in."
              : phase === "connected"
                ? "Sentence can now work with your GitHub repositories."
                : "You will get a one-time code and GitHub opens in your browser — no client ID or password to type."}
          </p>
        </div>
      </div>
      {phase === "waiting" && device ? (
        <div className="device-code-card">
          <span>One-time code</span>
          <strong>{device.userCode}</strong>
          <div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                void navigator.clipboard.writeText(device.userCode);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check size={14} /> : <Clipboard size={14} />}
              {copied ? "Copied" : "Copy code"}
            </button>
            <span className="device-code-hint">
              {polling.current ? "Checking…" : `Waiting on GitHub — ${elapsed}s`}
            </span>
          </div>
        </div>
      ) : null}
      {message ? <p className={`auth-message ${phase === "connected" ? "success" : ""}`}>{message}</p> : null}
    </Modal>
  );
}
