import type { ReactNode } from "react";

interface EditorialPageHeaderProps {
  title: string;
  subtitle: string;
  controls?: ReactNode;
}

export function EditorialPageHeader({
  title,
  subtitle,
  controls,
}: EditorialPageHeaderProps) {
  return (
    <section className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 lg:gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-headline text-[24px] leading-[1.25] md:text-[32px] xl:text-[38px] xl:leading-[1.12] tracking-[-0.02em] font-medium text-on-surface">
          {title}
        </h1>
        <p className="font-body text-[13px] text-on-surface-muted tabular-nums">
          {subtitle}
        </p>
      </div>
      {controls ? (
        <div className="flex flex-wrap items-center gap-2.5">{controls}</div>
      ) : null}
    </section>
  );
}
