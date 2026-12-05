"use client";

import { Button, type ButtonProps } from "@wawisys/ui";

/** Absende-Button mit Rückfrage (Löschen u. Ä.). Ohne Bestätigung wird nicht abgeschickt. */
export function ConfirmButton({ question, ...props }: ButtonProps & { question: string }) {
  return (
    <Button
      type="submit"
      {...props}
      onClick={(event) => {
        if (!window.confirm(question)) event.preventDefault();
      }}
    />
  );
}
