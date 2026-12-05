// Morph dialog (change bots-openrouter, design 5.1): the card becomes the body of a bot.
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { Checkbox } from "@/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Button } from "@/ui/button";
import { Label } from "@/ui/label";

export function MorphDialog() {
  const request = useAppStore((s) => s.morphRequest);
  const closeMorph = useAppStore((s) => s.closeMorph);
  const [keepCopy, setKeepCopy] = useState(true);

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(value) => {
        if (!value) closeMorph();
      }}
    >
      <DialogContent data-testid="morph-dialog" className="sm:max-w-[460px]" aria-describedby={undefined}>
        {request !== null && (
          <>
            <DialogHeader>
              <DialogTitle>Morph into bot</DialogTitle>
              <DialogDescription className="sr-only">Turn this card into the body of a bot.</DialogDescription>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              The card becomes the body of the bot: its text is the prompt the robot applies. The bot lands on the dock
              of this board.
            </p>
            <div className="flex items-center gap-2">
              <Checkbox
                id="morph-keep-copy"
                data-testid="morph-keep-copy"
                checked={keepCopy}
                onCheckedChange={(value) => setKeepCopy(value === true)}
              />
              <Label htmlFor="morph-keep-copy">Keep a copy of the original prompt card</Label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={closeMorph}>
                Cancel
              </Button>
              <Button
                data-testid="morph-confirm"
                onClick={() => {
                  const cardId = request.cardId;
                  closeMorph();
                  void useAppStore.getState().morphIntoBot(cardId, keepCopy);
                }}
              >
                Create bot
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
