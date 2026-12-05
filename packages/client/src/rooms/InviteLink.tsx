import { useRef, useState } from "react";

export function InviteLink({ url }: { url: string }) {
  const inviteInput = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      inviteInput.current?.focus();
      inviteInput.current?.select();
    }
  }

  return (
    <>
      <label>
        Link do pokoju
        <input ref={inviteInput} readOnly value={url} onFocus={(event) => event.target.select()} />
      </label>
      <button type="button" onClick={() => void copyInvitation()}>Kopiuj link</button>
      {copied && <p role="status">Skopiowano link.</p>}
    </>
  );
}
