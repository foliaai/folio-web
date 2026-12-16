"use client";

import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export const TooltipContent = ({
  className,
  sideOffset = 8,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      sideOffset={sideOffset}
      collisionPadding={12}
      className={cn(
        "z-[100] max-w-[min(18rem,calc(100vw-1.5rem))] rounded-lg bg-foreground px-3 py-2 text-xs leading-5 text-white shadow-lg",
        className,
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
);
