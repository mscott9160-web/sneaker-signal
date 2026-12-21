import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  accountStillExists,
  confirmWord,
  deletionMessages,
  isConfirmed,
  isEditorAccount,
  requestAccountDeletion,
  type DeletionOutcome,
} from "./account-deletion";
import { contactEmail } from "./routes";

type Props = {
  email: string;
  /** The account is gone: the page signs out and says so. */
  onDeleted: () => void;
  /** The server wants a fresh sign-in first. */
  onSignInAgain: () => void;
};

type Step = "closed" | "confirming" | "deleting" | "unknown" | "checking";

/**
 * "Delete your account", kept apart from the email choices so it works even when they fail to
 * load. Design and messages: docs/account-deletion.md.
 */
export function DeleteAccount({ email, onDeleted, onSignInAgain }: Props) {
  const [editor, setEditor] = useState<boolean | null | "checking">("checking");
  const [step, setStep] = useState<Step>("closed");
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const openButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const wordInput = useRef<HTMLInputElement>(null);
  const ids = useId();

  const checkEditor = () => {
    setEditor("checking");
    void isEditorAccount().then(setEditor);
  };
  useEffect(checkEditor, []);

  useEffect(() => {
    if (step === "confirming") heading.current?.focus();
  }, [step]);

  const close = () => {
    setStep("closed");
    setTyped("");
    setProblem("");
    // Wait for the button to be shown again before moving focus to it.
    requestAnimationFrame(() => openButton.current?.focus());
  };

  const finish = (outcome: DeletionOutcome) => {
    if (outcome === "deleted") return onDeleted();
    if (outcome === "sign_in_again") return onSignInAgain();
    if (outcome === "unknown") {
      setStep("unknown");
      return setMessage(deletionMessages.unknown);
    }
    setStep("confirming");
    setMessage(deletionMessages[outcome]);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (step === "deleting") return;
    if (!isConfirmed(typed)) {
      setProblem(`Type ${confirmWord} to confirm`);
      // Back to the field, so the problem is read out where it can be fixed.
      return wordInput.current?.focus();
    }
    setProblem("");
    setMessage("");
    setStep("deleting");
    finish(await requestAccountDeletion());
  };

  const checkAgain = async () => {
    setStep("checking");
    const exists = await accountStillExists();
    if (exists === false) return onDeleted();
    // Still there: nothing was deleted, so the person can simply try again.
    setStep(exists ? "closed" : "unknown");
    setMessage(
      exists ? "Your account was not deleted. You can try again." : deletionMessages.unknown,
    );
  };

  const busy = step === "deleting";

  return (
    <section className="delete-account" aria-labelledby={`${ids}-title`}>
      <h2 id={`${ids}-title`}>Delete your account</h2>
      <p>
        This permanently deletes your account, saved releases, and notification settings. It cannot
        be undone. Backup copies are deleted within 90 days.
      </p>

      {editor === "checking" && <p role="status">Checking your account...</p>}
      {editor === null && (
        <p role="status">
          Your account could not be checked.{" "}
          <button type="button" className="text-button" onClick={checkEditor}>
            Try again
          </button>
        </p>
      )}
      {editor === true && (
        <p>
          {deletionMessages.editor}
          {contactEmail && (
            <>
              {" "}
              To close it, <a href={`mailto:${contactEmail}`}>email us</a>.
            </>
          )}
        </p>
      )}

      {editor === false && step === "closed" && (
        <>
          {message && <p role="status">{message}</p>}
          <button
            type="button"
            className="danger-button"
            ref={openButton}
            onClick={() => {
              setMessage("");
              setStep("confirming");
            }}
          >
            Delete my account
          </button>
        </>
      )}

      {editor === false && (step === "confirming" || step === "deleting") && (
        <form
          className="delete-confirm"
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !busy) close();
          }}
          aria-labelledby={`${ids}-confirm`}
        >
          <h3 id={`${ids}-confirm`} ref={heading} tabIndex={-1}>
            Delete the account for {email}?
          </h3>
          <label htmlFor={`${ids}-word`}>Type {confirmWord} to confirm</label>
          <input
            id={`${ids}-word`}
            ref={wordInput}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={busy}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${ids}-problem` : undefined}
          />
          {problem && (
            <p id={`${ids}-problem`} className="field-problem" role="alert">
              {problem}
            </p>
          )}
          {message && (
            <p role="alert">
              {message}
              {contactEmail && (
                <>
                  {" "}
                  Or <a href={`mailto:${contactEmail}`}>email us</a>.
                </>
              )}
            </p>
          )}
          <div className="delete-actions">
            <button type="button" onClick={close} disabled={busy}>
              Keep my account
            </button>
            <button type="submit" className="danger-button">
              {busy ? "Deleting..." : "Permanently delete account"}
            </button>
          </div>
        </form>
      )}

      {editor === false && (step === "unknown" || step === "checking") && (
        <div role="alert">
          <p>{step === "checking" ? "Checking..." : message}</p>
          {step === "unknown" && (
            <button type="button" onClick={() => void checkAgain()}>
              Check again
            </button>
          )}
        </div>
      )}
    </section>
  );
}
