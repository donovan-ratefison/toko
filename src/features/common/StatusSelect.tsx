// Card status dropdown (inspector header, card menu).
import { Check, ChevronDown } from "lucide-react";
import { CARD_STATUSES, STATUS_LABELS } from "@/domain/card";
import type { CardStatus } from "@/domain/types";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { StatusDot } from "./StatusDot";

interface StatusSelectProps {
  value: CardStatus;
  onChange: (status: CardStatus) => void;
}

export function StatusSelect({ value, onChange }: StatusSelectProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" data-testid="status-select">
          <StatusDot status={value} />
          {STATUS_LABELS[value]}
          <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {CARD_STATUSES.map((status) => (
          <DropdownMenuItem
            key={status}
            data-testid={`status-option-${status}`}
            onSelect={() => onChange(status)}
          >
            <StatusDot status={status} />
            {STATUS_LABELS[status]}
            {status === value && <Check className="ml-auto size-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
