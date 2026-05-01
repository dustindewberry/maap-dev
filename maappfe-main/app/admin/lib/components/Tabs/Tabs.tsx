"use client";

interface Tab {
  key: string;
  label: string;
}

interface TabsProps {
  tabs: Tab[];
  activeTab: string;
  onTabChange: (key: string) => void;
  className?: string;
}

export function Tabs({ tabs, activeTab, onTabChange, className = "" }: TabsProps) {
  return (
    <div className={`flex ${className}`}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          className={`py-[10px] px-[16px] text-md transition-colors ${
            activeTab === tab.key
              ? "border-b-2 border-primary text-text-primary"
              : "text-gray-700 border-b-2 border-[#EDEEF1] hover:text-text-primary"
          }`}
          onClick={() => onTabChange(tab.key)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
