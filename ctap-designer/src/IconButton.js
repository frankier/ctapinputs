import React from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

export function IconButton({ icon: Icon, label, ...props }) {
  return (
    <button aria-label={label} title={label} {...props}>
      <Icon />
    </button>
  );
}

export function MoveButtons({ index, length, move, label }) {
  return (
    <>
      <IconButton
        icon={ArrowUp}
        label={"Move " + label + " up"}
        disabled={!index}
        onClick={() => move(-1)}
      />
      <IconButton
        icon={ArrowDown}
        label={"Move " + label + " down"}
        disabled={index === length - 1}
        onClick={() => move(1)}
      />
    </>
  );
}
