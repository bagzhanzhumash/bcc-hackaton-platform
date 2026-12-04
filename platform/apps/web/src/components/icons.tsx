import type { SVGProps } from 'react';

/**
 * Небольшой набор линейных иконок 20×20 (stroke = currentColor).
 * bcc-design 4.4.17 НЕ экспортирует иконки публично (пакет bcc-design-icons вшит внутрь и закрыт полем exports),
 * поэтому иконки проекта живут здесь. Размер меняется пропом size, цвет — CSS color родителя.
 */
export type IconProps = Omit<SVGProps<SVGSVGElement>, 'ref'> & { size?: number };

function Base({ size = 20, children, ...rest }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconShield = (p: IconProps) => (
  <Base {...p}><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></Base>
);
export const IconChecklist = (p: IconProps) => (
  <Base {...p}><path d="M9 6h11M9 12h11M9 18h11" /><path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17" /></Base>
);
export const IconCheckCircle = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.8" /></Base>
);
export const IconXCircle = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" /></Base>
);
export const IconMinusCircle = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M8 12h8" /></Base>
);
export const IconClock = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Base>
);
export const IconAlert = (p: IconProps) => (
  <Base {...p}><path d="M12 3.5L2.5 20h19L12 3.5z" /><path d="M12 10v4.5M12 17.5v.01" /></Base>
);
export const IconInfo = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></Base>
);
export const IconBlock = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></Base>
);
export const IconPhone = (p: IconProps) => (
  <Base {...p}><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></Base>
);
export const IconCode = (p: IconProps) => (
  <Base {...p}><path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5" /></Base>
);
export const IconTerminal = (p: IconProps) => (
  <Base {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9l3 3-3 3M12.5 15H17" /></Base>
);
export const IconGlobe = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" /></Base>
);
export const IconPlay = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5.5-3.5L10 8.5z" /></Base>
);
export const IconImage = (p: IconProps) => (
  <Base {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="9.5" r="1.6" /><path d="M21 16l-5-5-8 8" /></Base>
);
export const IconExpand = (p: IconProps) => (
  <Base {...p}><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" /></Base>
);
export const IconList = (p: IconProps) => (
  <Base {...p}><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" /><path d="M8 9h8M8 12.5h8M8 16h5" /></Base>
);
export const IconPlus = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></Base>
);
export const IconInbox = (p: IconProps) => (
  <Base {...p}><path d="M3 13l3-8h12l3 8v6H3v-6z" /><path d="M3 13h5l1.5 2.5h5L16 13h5" /></Base>
);
export const IconQueue = (p: IconProps) => (
  <Base {...p}><path d="M4 6h16M4 12h16M4 18h10" /><circle cx="19" cy="18" r="2" /></Base>
);
export const IconRefresh = (p: IconProps) => (
  <Base {...p}><path d="M20 11a8 8 0 00-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0014.3 4.9L20 16M20 20v-4h-4" /></Base>
);
export const IconLock = (p: IconProps) => (
  <Base {...p}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 018 0v3" /></Base>
);
export const IconUser = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.2-4 4.3-6 8-6s6.8 2 8 6" /></Base>
);
export const IconChevronLeft = (p: IconProps) => (
  <Base {...p}><path d="M15 5l-7 7 7 7" /></Base>
);
export const IconChevronRight = (p: IconProps) => (
  <Base {...p}><path d="M9 5l7 7-7 7" /></Base>
);
export const IconBook = (p: IconProps) => (
  <Base {...p}><path d="M4 5.5A2.5 2.5 0 016.5 3H20v15H6.5A2.5 2.5 0 004 20.5v-15z" /><path d="M4 20.5A2.5 2.5 0 016.5 23H20v-5" /></Base>
);
export const IconBulb = (p: IconProps) => (
  <Base {...p}><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 00-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0012 3z" /></Base>
);
export const IconEye = (p: IconProps) => (
  <Base {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></Base>
);
