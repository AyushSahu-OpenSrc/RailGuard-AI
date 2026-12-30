export interface TabOption<T extends string> {
  id: T;
  label: string;
}

interface TabBarProps<T extends string> {
  tabs: TabOption<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}

export function TabBar<T extends string>({
  tabs,
  activeId,
  onChange,
  ariaLabel = "Section tabs",
}: TabBarProps<T>) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition duration-150 ${
              active
                ? "bg-rg-primary text-white shadow-sm"
                : "rg-glass text-rg-ink hover:border-rg-blue hover:bg-white/95"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
