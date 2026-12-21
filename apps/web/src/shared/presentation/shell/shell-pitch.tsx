import type { SVGProps } from "react";

export function ShellPitch(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 170 170" fill="none" {...props}>
      <path
        d="M8 0H28V170H8ZM48 0H68V170H48ZM88 0H108V170H88Z"
        fill="currentColor"
        opacity=".035"
      />
      <g stroke="currentColor" opacity=".18">
        <path d="M8 0V170M8 85H162" />
        <circle cx="85" cy="85" r="30" />
      </g>
      <circle cx="40" cy="73" r="3" fill="currentColor" opacity=".76" />
      <path d="M40 73Q20 100 61 112" stroke="currentColor" opacity=".54" strokeDasharray="3 4" />
    </svg>
  );
}
