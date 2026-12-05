import { useRef, useState } from "react";

export function InviteLink({ url }: { url: string }) {
  const inviteInput = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState("");

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("Skopiowano link.");
    } catch {
      inviteInput.current?.focus();
      inviteInput.current?.select();
      setFeedback("Zaznaczono cały link. Skopiuj go ręcznie.");
    }
  }

  return (
    <>
      <label>
        Link do pokoju
        <input ref={inviteInput} readOnly value={url} onFocus={(event) => event.target.select()} />
      </label>
      <button type="button" onClick={() => void copyInvitation()}>Kopiuj link</button>
      {feedback && <p role="status">{feedback}</p>}
    </>
  );
}
