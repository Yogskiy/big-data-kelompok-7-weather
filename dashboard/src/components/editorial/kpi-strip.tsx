export interface KpiItem {
  label: string;
  value: string;
  context: string;
}

export function EditorialKpiStrip({ items }: { items: readonly KpiItem[] }) {
  return (
    <section
      aria-label="Ringkasan metrik utama"
      className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 lg:gap-8 py-3 border-y border-outline"
    >
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-0.5">
          <span className="font-label text-[13px] font-medium text-on-surface-muted">
            {item.label}
          </span>
          <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
            {item.value}
          </span>
          <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
            {item.context}
          </span>
        </div>
      ))}
    </section>
  );
}
